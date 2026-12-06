import { useCallback } from 'react';
import { baseApi, clearAccessToken, isRtkApiError } from '@/shared/api';
import { useAppDispatch } from '@/shared/store';
import { AnalyticsEvent, trackEvent } from '@/shared/utils/track-event';
import { useLogoutMutation } from '../api/auth-api';

// Resolves to false when the server call failed. Local sign-out happens
// either way, so a dead session cannot keep the user in the app.
export function useLogout() {
  const dispatch = useAppDispatch();
  const [performLogout, { isLoading }] = useLogoutMutation();

  const logout = useCallback(async (): Promise<boolean> => {
    const result = await performLogout();

    // Cleared before the caller navigates, so the guest middleware
    // no longer finds a cached user.
    clearAccessToken();
    dispatch(baseApi.util.resetApiState());

    const isLoggedOut = !isRtkApiError(result);
    if (isLoggedOut) {
      trackEvent(AnalyticsEvent.Logout);
    }

    return isLoggedOut;
  }, [dispatch, performLogout]);

  return { logout, isLoading };
}
