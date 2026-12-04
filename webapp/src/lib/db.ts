import { SEED_PRESETS } from '../data/presets'
import type { Chat, Memory, Message, Preset } from './types'

const DB_NAME = 'ruxi_react'
const DB_VERSION = 2

export type StoreName = 'presets' | 'chats' | 'messages' | 'memories'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('presets')) {
        db.createObjectStore('presets', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('chats')) {
        const store = db.createObjectStore('chats', { keyPath: 'id' })
        store.createIndex('updatedAt', 'updatedAt')
      }
      if (!db.objectStoreNames.contains('messages')) {
        const store = db.createObjectStore('messages', { keyPath: 'id' })
        store.createIndex('chatId_createdAt', ['chatId', 'createdAt'])
      }
      if (!db.objectStoreNames.contains('memories')) {
        const store = db.createObjectStore('memories', { keyPath: 'id' })
        store.createIndex('createdAt', 'createdAt')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('本地数据库打开失败'))
  })
  return dbPromise
}

function tx<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (objectStore: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode)
        const request = run(transaction.objectStore(store))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('本地数据库写入失败'))
      }),
  )
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function getAll<T>(store: StoreName): Promise<T[]> {
  return tx<T[]>(store, 'readonly', (objectStore) => objectStore.getAll() as IDBRequest<T[]>)
}

export function put<T>(store: StoreName, value: T): Promise<IDBValidKey> {
  return tx<IDBValidKey>(store, 'readwrite', (objectStore) => objectStore.put(value))
}

export function remove(store: StoreName, key: string): Promise<undefined> {
  return tx<undefined>(store, 'readwrite', (objectStore) => objectStore.delete(key))
}

export function messagesFor(chatId: string): Promise<Message[]> {
  return open().then(
    (db) =>
      new Promise<Message[]>((resolve, reject) => {
        const transaction = db.transaction('messages', 'readonly')
        const index = transaction.objectStore('messages').index('chatId_createdAt')
        const range = IDBKeyRange.bound([chatId, 0], [chatId, Number.MAX_SAFE_INTEGER])
        const request = index.getAll(range)
        request.onsuccess = () => resolve(request.result as Message[])
        request.onerror = () => reject(request.error)
      }),
  )
}

export async function loadPresets(): Promise<Preset[]> {
  const existing = await getAll<Preset>('presets')
  if (existing.length > 0) {
    return existing.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  const now = Date.now()
  const seeded: Preset[] = SEED_PRESETS.map((preset, index) => ({
    ...preset,
    id: `preset-${index + 1}`,
    createdAt: now + index,
    updatedAt: now + index,
  }))
  await Promise.all(seeded.map((preset) => put('presets', preset)))
  return seeded.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function loadChats(): Promise<Chat[]> {
  const chats = await getAll<Chat>('chats')
  return chats.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function ensureDemoChat(preset: Preset): Promise<Chat> {
  const chats = await loadChats()
  const found = chats.find((chat) => chat.presetId === preset.id)
  if (found) return found
  const now = Date.now()
  const chat: Chat = {
    id: uid(),
    presetId: preset.id,
    title: preset.name,
    createdAt: now,
    updatedAt: now,
  }
  await put('chats', chat)
  const opening: Message[] = [
    { id: uid(), chatId: chat.id, role: 'assistant', content: preset.greeting, createdAt: now },
    {
      id: uid(),
      chatId: chat.id,
      role: 'user',
      content: '今天有点累，不太想说话。',
      createdAt: now + 1000,
    },
    {
      id: uid(),
      chatId: chat.id,
      role: 'assistant',
      content: '那就先不说话。水在炉子上，坐一会儿。',
      createdAt: now + 2000,
    },
  ]
  await Promise.all(opening.map((message) => put('messages', message)))
  return chat
}


export async function saveMemory(content: string): Promise<Memory> {
  const memory: Memory = { id: uid(), content: content.trim(), createdAt: Date.now() }
  await put('memories', memory)
  return memory
}

export async function listMemories(): Promise<Memory[]> {
  const memories = await getAll<Memory>('memories')
  return memories.sort((a, b) => b.createdAt - a.createdAt)
}

export async function searchMemories(query: string, limit = 5): Promise<Memory[]> {
  const keyword = query.trim().toLowerCase()
  const memories = await listMemories()
  if (!keyword) return memories.slice(0, limit)
  return memories
    .filter((memory) => memory.content.toLowerCase().includes(keyword))
    .slice(0, limit)
}

export async function deleteMemory(id: string): Promise<void> {
  await remove('memories', id)
}
