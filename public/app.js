const search = document.querySelector('#search')
const results = document.querySelector('#results')
const count = document.querySelector('#result-count')
const modal = document.querySelector('#person-modal')
const editButton = document.querySelector('#edit-profile')
const addButton = document.querySelector('#add-person')
const modalContent = document.querySelector('#modal-content')
const offlineBanner = document.querySelector('#offline-banner')
const ACTION_QUEUE_KEY = 'people-directory-pending-actions'
let people = []
let currentPerson = null
let mode = 'view'

function getPendingActions() {
  const raw = localStorage.getItem(ACTION_QUEUE_KEY)
  return raw ? JSON.parse(raw) : []
}

function savePendingActions(actions) {
  localStorage.setItem(ACTION_QUEUE_KEY, JSON.stringify(actions))
}

function queueAction(action) {
  const actions = getPendingActions()
  actions.push(action)
  savePendingActions(actions)
  updateOfflineStatus()
}

async function syncPendingActions() {
  if (!navigator.onLine) return
  const queue = getPendingActions()
  if (!queue.length) return

  const remaining = []
  const idMap = {}

  for (const action of queue) {
    try {
      if (action.type === 'update' && idMap[action.id]) {
        action.id = idMap[action.id]
      }

      if (action.type === 'create') {
        const response = await fetch('/api/people', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action.data),
        })
        if (!response.ok) throw new Error('Create failed')
        const serverPerson = await response.json()
        people = people.map((person) => person.id === action.tempId ? serverPerson : person)
        if (currentPerson?.id === action.tempId) {
          currentPerson = serverPerson
        }
        idMap[action.tempId] = serverPerson.id

        queue.forEach((queuedAction) => {
          if (queuedAction.type === 'update' && queuedAction.id === action.tempId) {
            queuedAction.id = serverPerson.id
          }
        })
      } else if (action.type === 'update') {
        const response = await fetch(`/api/people/${action.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action.data),
        })
        if (!response.ok) throw new Error('Update failed')
        const serverPerson = await response.json()
        people = people.map((person) => person.id === action.id ? serverPerson : person)
        if (currentPerson?.id === action.id) {
          currentPerson = serverPerson
        }
      }
    } catch (error) {
      remaining.push(action)
    }
  }

  savePendingActions(remaining)
  updateOfflineStatus()
  if (!remaining.length) {
    loadPeople()
  }
}

function getPhotoSrc(person) {
  return person?.photo || '/images/placeholder.svg'
}

function renderDetails(person) {
  return `
    <dl>
      <div><dt>Phone number</dt><dd>${person.number}</dd></div>
      <div><dt>Address</dt><dd>${person.address}</dd></div>
      <div><dt>Email</dt><dd>${person.email}</dd></div>
    </dl>
  `
}

function renderForm(person, isNew = false) {
  const photoValue = person?.photo || ''
  return `
    <form id="profile-form" class="profile-form">
      <div class="form-grid">
        <label>
          Name
          <input name="name" value="${person?.name || ''}" required />
        </label>
        <label>
          Email
          <input name="email" type="email" value="${person?.email || ''}" required />
        </label>
        <label>
          Phone number
          <input name="number" value="${person?.number || ''}" required />
        </label>
        <label>
          Address
          <input name="address" value="${person?.address || ''}" required />
        </label>
        <div class="upload-area">
          <input name="photo" type="hidden" value="${photoValue}" />
          <input id="photo-upload" name="photoUpload" type="file" accept="image/*" hidden />
          <button id="photo-upload-btn" class="secondary-btn" type="button">Choose photo</button>
          <span id="photo-upload-status">${photoValue ? 'Current photo selected' : 'No file chosen'}</span>
        </div>
      </div>
      <div class="form-actions">
        <button class="primary-btn" type="submit">${isNew ? 'Create person' : 'Save changes'}</button>
        <button id="cancel-edit" class="secondary-btn" type="button">Cancel</button>
      </div>
    </form>
  `
}

function showPerson(person) {
  currentPerson = person
  mode = 'view'
  document.querySelector('#modal-photo').src = getPhotoSrc(person)
  document.querySelector('#modal-photo').alt = `${person.name}'s profile photo`
  document.querySelector('#modal-name').textContent = person.name
  modalContent.innerHTML = renderDetails(person)
  editButton.style.display = 'inline-flex'
  modal.showModal()
}

function enterEditMode() {
  if (!currentPerson) return
  mode = 'edit'
  modalContent.innerHTML = renderForm(currentPerson)
  const form = document.querySelector('#profile-form')
  const photoInput = form.elements.photo
  const uploadInput = form.elements.photoUpload
  const uploadButton = form.querySelector('#photo-upload-btn')
  const uploadStatus = form.querySelector('#photo-upload-status')
  const preview = document.querySelector('#modal-photo')
  const updatePreview = () => {
    preview.src = photoInput.value.trim() || getPhotoSrc(currentPerson)
  }
  updatePreview()
  uploadButton.addEventListener('click', () => uploadInput.click())
  uploadInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result
      preview.src = dataUrl
      photoInput.value = dataUrl
      uploadStatus.textContent = file.name
    }
    reader.readAsDataURL(file)
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const updatedPerson = {
      ...currentPerson,
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      number: form.elements.number.value.trim(),
      address: form.elements.address.value.trim(),
      photo: form.elements.photo.value.trim() || getPhotoSrc(currentPerson),
    }

    try {
      const response = await fetch(`/api/people/${currentPerson.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedPerson),
      })

      if (response.ok) {
        const savedPerson = await response.json()
        people = people.map((person) => person.id === savedPerson.id ? savedPerson : person)
        currentPerson = savedPerson
        mode = 'view'
        modalContent.innerHTML = renderDetails(savedPerson)
        document.querySelector('#modal-name').textContent = savedPerson.name
        document.querySelector('#modal-photo').src = getPhotoSrc(savedPerson)
        document.querySelector('#modal-photo').alt = `${savedPerson.name}'s profile photo`
        render()
        return
      }

      throw new Error('Network update failed')
    } catch (error) {
      queueAction({ type: 'update', id: currentPerson.id, data: updatedPerson })
      people = people.map((person) => person.id === currentPerson.id ? { ...updatedPerson, offline: true } : person)
      currentPerson = { ...updatedPerson, offline: true }
      mode = 'view'
      modalContent.innerHTML = renderDetails(currentPerson)
      document.querySelector('#modal-name').textContent = currentPerson.name
      document.querySelector('#modal-photo').src = getPhotoSrc(currentPerson)
      document.querySelector('#modal-photo').alt = `${currentPerson.name}'s profile photo`
      render()
    }
  })
  document.querySelector('#cancel-edit').addEventListener('click', () => {
    mode = 'view'
    modalContent.innerHTML = renderDetails(currentPerson)
  })
}

function openCreateModal() {
  currentPerson = null
  mode = 'create'
  document.querySelector('#modal-name').textContent = 'New person'
  document.querySelector('#modal-photo').src = '/images/placeholder.svg'
  document.querySelector('#modal-photo').alt = 'New profile photo'
  modalContent.innerHTML = renderForm(null, true)
  editButton.style.display = 'none'
  const form = document.querySelector('#profile-form')
  const photoInput = form.elements.photo
  const uploadInput = form.elements.photoUpload
  const uploadButton = form.querySelector('#photo-upload-btn')
  const uploadStatus = form.querySelector('#photo-upload-status')
  const preview = document.querySelector('#modal-photo')
  const updatePreview = () => {
    preview.src = photoInput.value.trim() || '/images/placeholder.svg'
  }
  updatePreview()
  uploadButton.addEventListener('click', () => uploadInput.click())
  uploadInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result
      preview.src = dataUrl
      photoInput.value = dataUrl
      uploadStatus.textContent = file.name
    }
    reader.readAsDataURL(file)
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const newPerson = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      number: form.elements.number.value.trim(),
      address: form.elements.address.value.trim(),
      photo: form.elements.photo.value.trim() || '/images/placeholder.svg',
    }

    try {
      const response = await fetch('/api/people', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newPerson),
      })

      if (response.ok) {
        const createdPerson = await response.json()
        people = [...people, createdPerson]
        currentPerson = createdPerson
        mode = 'view'
        document.querySelector('#modal-photo').src = getPhotoSrc(createdPerson)
        document.querySelector('#modal-photo').alt = `${createdPerson.name}'s profile photo`
        document.querySelector('#modal-name').textContent = createdPerson.name
        modalContent.innerHTML = renderDetails(createdPerson)
        editButton.style.display = 'inline-flex'
        render()
        return
      }

      throw new Error('Network create failed')
    } catch (error) {
      const tempId = Date.now()
      const offlinePerson = {
        ...newPerson,
        id: tempId,
        photo: newPerson.photo,
        offline: true,
      }
      people = [...people, offlinePerson]
      queueAction({ type: 'create', tempId, data: newPerson })
      currentPerson = offlinePerson
      mode = 'view'
      document.querySelector('#modal-photo').src = getPhotoSrc(offlinePerson)
      document.querySelector('#modal-photo').alt = `${offlinePerson.name}'s profile photo`
      document.querySelector('#modal-name').textContent = offlinePerson.name
      modalContent.innerHTML = renderDetails(offlinePerson)
      editButton.style.display = 'inline-flex'
      render()
    }
  })
  modal.showModal()
}

function render() {
  const query = search.value.trim().toLowerCase()
  const matches = people.filter((person) => person.name.toLowerCase().includes(query))
  count.textContent = `${matches.length} ${matches.length === 1 ? 'person' : 'people'} found`
  results.innerHTML = matches.length ? '' : '<p class="empty">No people matched your search yet.</p>'
  matches.forEach((person) => {
    const card = document.createElement('article')
    card.className = 'person-card'
    card.innerHTML = `
      <img src="${getPhotoSrc(person)}" alt="" />
      <div class="meta">
        <button class="person-name">${person.name}</button>
        <p>${person.email}</p>
        <p>${person.number}</p>
        <p>${person.address}</p>
      </div>
    `
    card.querySelector('button').addEventListener('click', () => showPerson(person))
    results.append(card)
  })
}

function updateOfflineStatus() {
  const isOffline = !navigator.onLine
  const pendingCount = getPendingActions().length
  offlineBanner.hidden = !isOffline && !pendingCount
  const bannerText = document.querySelector('#offline-text')
  if (bannerText) {
    if (isOffline) {
      bannerText.textContent = 'You are offline. Changes will sync when you reconnect.'
    } else if (pendingCount) {
      bannerText.textContent = `${pendingCount} pending change${pendingCount === 1 ? '' : 's'} waiting to sync.`
    }
  }
}

window.addEventListener('online', async () => {
  await syncPendingActions()
  updateOfflineStatus()
})
window.addEventListener('offline', updateOfflineStatus)
updateOfflineStatus()

document.querySelector('#close-modal').addEventListener('click', () => {
  mode = 'view'
  modal.close()
})
editButton.addEventListener('click', enterEditMode)
addButton.addEventListener('click', openCreateModal)
search.addEventListener('input', render)
modal.addEventListener('click', (event) => {
  if (event.target === modal) {
    mode = 'view'
    modal.close()
  }
})
async function getCachedPeople() {
  const cachedApi = await caches.match('/api/people')
  if (cachedApi) {
    return cachedApi.json()
  }

  const cachedFallback = await caches.match('/data/people.json')
  if (cachedFallback) {
    return cachedFallback.json()
  }

  return null
}

async function loadPeople() {
  if (!navigator.onLine) {
    const data = await getCachedPeople()
    if (data) {
      people = data
      render()
      return
    }
    results.innerHTML = '<p class="empty">Offline and no cached people data found.</p>'
    return
  }

  try {
    const response = await fetch('/api/people')
    const data = await response.json()
    people = data
    render()
  } catch (error) {
    const data = await getCachedPeople()
    if (data) {
      people = data
      render()
      return
    }
    results.innerHTML = '<p class="empty">Offline and no cached people data found.</p>'
  }
}

async function initApp() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js').catch((err) => {
        console.warn('Service worker registration failed:', err)
      })
    })

    navigator.serviceWorker.ready
      .then(async () => {
        await syncPendingActions()
        updateOfflineStatus()
      })
      .catch(() => {})
  }

  await loadPeople()
}

initApp()

let deferredPrompt = null
const installButton = document.querySelector('#install-app')

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  deferredPrompt = event
  installButton.style.display = 'inline-flex'
})

installButton?.addEventListener('click', async () => {
  if (!deferredPrompt) return
  deferredPrompt.prompt()
  const choice = await deferredPrompt.userChoice
  if (choice.outcome === 'accepted') {
    console.log('User accepted the install prompt')
  } else {
    console.log('User dismissed the install prompt')
  }
  deferredPrompt = null
  installButton.style.display = 'none'
})
