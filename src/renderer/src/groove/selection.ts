/** Which groove the Pattern Editor opens, shared between the library and the editor. */
const KEY = 'levora.editGroove'
let memory = ''

export function setEditGroove(id: string): void {
  memory = id
  try {
    sessionStorage.setItem(KEY, id)
  } catch {
    /* storage unavailable: memory is enough */
  }
}

export function getEditGroove(): string {
  try {
    return sessionStorage.getItem(KEY) ?? memory
  } catch {
    return memory
  }
}
