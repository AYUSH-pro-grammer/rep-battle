/** Loads Google Identity Services and draws its "Continue with Google" button. */
type Gis = {
  accounts: {
    id: {
      initialize(options: Record<string, unknown>): void
      renderButton(parent: HTMLElement, options: Record<string, unknown>): void
      disableAutoSelect(): void
    }
  }
}
declare global {
  interface Window { google?: Gis }
}

let loading: Promise<Gis> | null = null
let initializedFor: string | null = null
let handler: (credential: string) => void = () => {}

function load(): Promise<Gis> {
  loading ??= new Promise<Gis>((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(window.google)
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google sign-in did not start.')))
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('Google sign-in could not load. Check your connection.'))
    }
    document.head.append(script)
  })
  return loading
}

export async function renderGoogleButton(
  parent: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void,
  text: 'continue_with' | 'signup_with' = 'continue_with',
) {
  const gis = await load()
  handler = onCredential
  if (initializedFor !== clientId) {
    gis.accounts.id.initialize({
      client_id: clientId,
      callback: (response: { credential?: string }) => response.credential && handler(response.credential),
      ux_mode: 'popup',
      auto_select: false,
      itp_support: true,
    })
    initializedFor = clientId
  }
  parent.replaceChildren()
  gis.accounts.id.renderButton(parent, {
    type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text,
    logo_alignment: 'center', width: Math.round(Math.min(400, Math.max(220, parent.offsetWidth))),
  })
}

/** After signing out, stop Google from signing the person straight back in. */
export function forgetGoogleChoice() {
  window.google?.accounts.id.disableAutoSelect()
}
