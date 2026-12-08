import { useRef, useState } from 'react'
import { Dialog } from '@javanix-portal/widgets'
import { buttonClass, primaryClass } from '../../components/Section'
import { useT } from '../../i18n'
import { useSubmit } from './ItemForms'
import { NameField } from './NameField'
import { useCreateNode, type TreeItem } from './queries'

interface Props {
  /** The task the first new task comes after. */
  item: TreeItem
  announce: (message: string) => void
  onClose: () => void
}

/**
 * New task after a task, in one request (the node and its edge). Create closes the dialog; Create and add next keeps
 * it open with the new task as the next source, so a chain is typed in a row. The id is made per task and kept until
 * it is created, so a repeated submit is the same request; a rejected request stored nothing and can be sent again.
 */
export function SuccessorDialog({ item, announce, onClose }: Props) {
  const t = useT()
  const [source, setSource] = useState(item)
  const [id, setId] = useState(() => crypto.randomUUID())
  const [title, setTitle] = useState('')
  const [made, setMade] = useState<string[]>([])
  const createNode = useCreateNode()
  const keepOpen = useRef(false)
  const { busy, error, submit } = useSubmit(async () => {
    const name = title.trim()
    const node = await createNode.mutateAsync({
      id,
      parentId: source.parentId as string,
      title: name,
      predecessorIds: [source.id],
    })
    announce(t('tree.announce.created', { title: name }))
    if (!keepOpen.current) {
      onClose()
      return
    }
    setMade([...made, name])
    setSource(node)
    setId(crypto.randomUUID())
    setTitle('')
  })

  return (
    <Dialog title={t('tree.successor.title', { title: source.title })} onClose={onClose}>
      {/* a new key per task: the name field is empty and focused again for the next one */}
      <form
        key={id}
        onSubmit={(e) => {
          keepOpen.current = false
          void submit(e)
        }}
      >
        {made.length > 0 && <p className="text-muted mb-3">{t('tree.successor.added', { titles: made.join(', ') })}</p>}
        <NameField value={title} onChange={setTitle} invalid={error !== null} />
        {error && (
          <p role="alert" className="text-danger mt-3">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className={buttonClass} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy || title.trim() === ''}
            onClick={(e) => {
              keepOpen.current = true
              void submit(e)
            }}
          >
            {t('tree.successor.addNext')}
          </button>
          <button type="submit" className={primaryClass} disabled={busy || title.trim() === ''}>
            {t('tree.create')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
