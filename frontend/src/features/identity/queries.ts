import { markSessionEnded, safeRedirect } from '@javanix-portal/widgets'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { ApiError } from '../../api/problems'

export const ME_KEY = ['me'] as const

/**
 * The signed-in user, or null when the session is missing (401). Asked again whenever the tab regains focus: the session
 * can end elsewhere (signing out of another portal app ends it everywhere), and without a request the page would show a
 * signed-in screen until it is reloaded. A 401 after having been signed in says so on the sign-in screen.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ client }) => {
      const { data, error, response } = await api.GET('/api/v1/me')
      if (response.status === 401) {
        if (client.getQueryData(ME_KEY)) markSessionEnded()
        return null
      }
      if (error) throw new ApiError(error)
      return data
    },
  })
}

/**
 * Signs out (the account section and the shell's profile menu share it): the server answers with the
 * identity provider's end-session URL (or `/`), the cache is dropped and the browser navigates there. When the
 * server refuses or is unreachable the user stays signed in (a local clear would not end the server session):
 * `failed` is true until the next attempt and `signOut` can simply be called again.
 */
export function useSignOut() {
  const qc = useQueryClient()
  const { mutate, isError } = useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/api/v1/auth/logout')
      if (!data) throw new ApiError(error)
      return data
    },
    onSuccess: (data) => {
      qc.clear()
      window.location.assign(safeRedirect(data.redirectUrl))
    },
  })
  return { signOut: () => mutate(), failed: isError }
}
