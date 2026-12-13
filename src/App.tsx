import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, authErrorMessage, loginWithGoogle, loginWithPassword, registerWithPassword, useAuth } from './lib/auth'
import { saveProfileName } from './lib/data'
import { isConfigured } from './lib/firebase'
import { Home } from './pages/Home'
import { CampaignLayout } from './pages/CampaignLayout'
import { EntryDetail, EntryList } from './pages/Compendium'
import { CharacterList } from './pages/Characters'
import { FoeList } from './pages/Foes'
import { ItemList } from './pages/Items'
import { PictureList } from './pages/Pictures'
import { SheetPage } from './components/SheetPage'
import { SettingsPage } from './pages/Settings'

export default function App() {
  if (!isConfigured) return <NotConfigured />
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}

function Gate() {
  const { user, name, loading } = useAuth()
  if (loading) return <div className="center-screen">Cargando…</div>
  if (!user) return <Login />
  if (!name) return <ChooseName />
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/p/:cid" element={<CampaignLayout />}>
          <Route index element={null} />
          <Route path="personajes" element={<CharacterList />} />
          <Route path="personajes/:id" element={<SheetPage />} />
          <Route path="pnj" element={<EntryList kind="npc" />} />
          <Route path="pnj/:id" element={<EntryDetail kind="npc" />} />
          <Route path="enemigos" element={<FoeList />} />
          <Route path="objetos" element={<ItemList />} />
          <Route path="imagenes" element={<PictureList />} />
          <Route path="regiones" element={<EntryList kind="region" />} />
          <Route path="regiones/:id" element={<EntryDetail kind="region" />} />
          <Route path="ajustes" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}

function Login() {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(authErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center-screen">
      <div className="login card">
        <h1 className="brand">Roly</h1>
        <p className="hint">La mesa de vuestra partida: fichas, dados, personajes y combate, todo compartido.</p>
        <button className="btn primary wide" disabled={busy} onClick={() => run(loginWithGoogle)}>
          Entrar con Google
        </button>
        <div className="divider">o con usuario y contraseña</div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(() => loginWithPassword(user, pass))
          }}
        >
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Usuario" autoComplete="username" />
          <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Contraseña" type="password" autoComplete="current-password" />
          <div className="row">
            <button className="btn wide" type="submit" disabled={busy || !user || !pass}>
              Entrar
            </button>
            <button className="btn ghost wide" type="button" disabled={busy || !user || !pass} onClick={() => run(() => registerWithPassword(user, pass))}>
              Crear cuenta
            </button>
          </div>
        </form>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  )
}

function ChooseName() {
  const { user } = useAuth()
  const [name, setName] = useState(user?.displayName?.split(' ')[0] ?? '')
  const [error, setError] = useState('')
  return (
    <div className="center-screen">
      <form
        className="login card"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await saveProfileName(user!.uid, name.trim())
          } catch (err) {
            setError(authErrorMessage(err))
          }
        }}
      >
        <h2>¿Cómo te llamamos?</h2>
        <p className="hint">Es el nombre que verán los demás en la mesa. Lo puedes cambiar luego.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" autoFocus maxLength={30} />
        <button className="btn primary wide" disabled={!name.trim()}>
          Continuar
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  )
}

function NotConfigured() {
  return (
    <div className="center-screen">
      <div className="login card">
        <h1 className="brand">Roly</h1>
        <h2>Falta conectar Firebase</h2>
        <p>
          Sigue los pasos de <code>LEEME.md</code> y pega la configuración de tu proyecto en <code>src/firebase-config.ts</code>.
        </p>
      </div>
    </div>
  )
}
