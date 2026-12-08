// The app's own confirmation and message boxes. The browser's built-in ones are not shown everywhere
// (embedded browsers answer "Cancel" without asking), which silently stops the action they guard.

function open(message: string, ok: string, cancel?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const box = document.createElement('dialog')
    box.className = 'm-auto w-[90vw] max-w-sm rounded-3xl bg-white p-6 shadow-2xl backdrop:bg-black/40'

    const text = document.createElement('p')
    text.className = 'whitespace-pre-line text-sm text-ink'
    text.textContent = message

    const form = document.createElement('form')
    form.method = 'dialog'
    form.className = 'mt-5 flex justify-end gap-2'
    const button = (label: string, value: string, look: string) => {
      const b = document.createElement('button')
      b.value = value
      b.textContent = label
      b.className = `rounded-full px-5 py-2 text-sm font-semibold ${look}`
      form.append(b)
    }
    if (cancel) button(cancel, 'cancel', 'bg-slate-800 text-slate-200')
    button(ok, 'ok', 'bg-ink text-white')

    box.append(text, form)
    box.addEventListener('close', () => { box.remove(); resolve(box.returnValue === 'ok') })
    document.body.append(box)
    box.showModal()
  })
}

/** Ask before doing something that can't be undone. Escape counts as Cancel. */
export const askConfirm = (message: string, ok: string) => open(message, ok, 'Cancel')

/** Tell the user why something didn't happen */
export const notify = (message: string) => { void open(message, 'OK') }
