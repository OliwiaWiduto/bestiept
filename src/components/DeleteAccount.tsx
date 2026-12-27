import { useState } from 'react'
import { useT } from '../i18n'
import { deleteAccount } from '../lib/sync'
import { Sheet, toast } from './ui'

/** Settings > Account: delete the account and everything in it (needed for the App Store, see supabase/delete-account.sql). */
export function DeleteAccount() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const ok = await deleteAccount()
    setBusy(false)
    if (!ok) toast(t('deleteAccountFailed'))
  }
  const close = () => { if (!busy) setOpen(false) }
  return (
    <>
      <button className="btn ghost" style={{ color: 'var(--cherry)', border: 'none' }} onClick={() => setOpen(true)}>{t('deleteAccount')}</button>
      <Sheet open={open} onClose={close} title={t('deleteAccountQ')}>
        <p style={{ margin: 0 }}>{t('deleteAccountBody')}</p>
        <button className="btn primary block" disabled={busy} onClick={go}>{busy ? t('deleteAccountBusy') : t('deleteAccountYes')}</button>
        <button className="btn ghost block" style={{ border: 'none' }} disabled={busy} onClick={close}>{t('deleteAccountKeep')}</button>
      </Sheet>
    </>
  )
}
