import { AccountDataSection, CSRF_COOKIE, CSRF_HEADER, readCookie, safeRedirect } from '@javanix-portal/widgets'
import { api } from '../../api/client'
import { ApiError, errorKey } from '../../api/problems'
import { useT } from '../../i18n'

function fileName(disposition: string | null): string {
  return /filename="?([^";]+)"?/.exec(disposition ?? '')?.[1] ?? 'skill-tree-export.json'
}

class DeleteFailedError extends Error {}

/** Export of the user's data and deletion of the account: the flow is the widgets `AccountDataSection`, the calls and the texts are ours. */
export function DataSection() {
  const t = useT()

  async function exportData() {
    const { data, error, response } = await api.GET('/api/v1/me/export', { parseAs: 'blob' })
    if (error !== undefined) throw new ApiError(error)
    const url = URL.createObjectURL(data as Blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName(response.headers.get('Content-Disposition'))
    link.click()
    URL.revokeObjectURL(url)
  }

  /**
   * The dialog is the only confirmation. The shared library's `POST /account/delete` has the IdP erase the identity (the app's data follows by back-channel) and answers `{redirect}`;
   * any non-2xx (or a network failure) means nothing was deleted, so the rejection keeps the dialog open with an error and allows a retry.
   */
  async function deleteAccount(): Promise<void> {
    let redirect: string | null
    try {
      const token = readCookie(CSRF_COOKIE)
      const response = await fetch('/account/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...(token ? { [CSRF_HEADER]: token } : {}) },
      })
      if (!response.ok) throw new DeleteFailedError()
      const body = (await response.json()) as { redirect?: string | null }
      redirect = typeof body.redirect === 'string' && body.redirect !== '' ? body.redirect : null
    } catch {
      throw new DeleteFailedError()
    }
    window.location.assign(redirect === null ? '/' : safeRedirect(redirect))
    // never settles: the section keeps the dialog busy until the page is gone, so a second tap does nothing
    return new Promise<void>(() => {})
  }

  return (
    <AccountDataSection
      labels={{
        cancel: t('common.cancel'),
        dataTitle: t('data.title'),
        exportData: t('data.export'),
        exporting: t('data.exporting'),
        deleteAccount: t('data.delete'),
        deleteAccountTitle: t('data.deleteTitle'),
        deleteAccountConfirm: t('data.deleteConfirm'),
      }}
      deleteBody={t('data.deleteBody')}
      errorText={(e) => (e instanceof DeleteFailedError ? t('data.deleteFailed') : t(errorKey(e)))}
      onExport={exportData}
      onDelete={deleteAccount}
    />
  )
}
