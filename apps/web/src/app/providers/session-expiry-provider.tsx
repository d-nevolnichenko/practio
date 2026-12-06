import { ReactNode, useEffect } from 'react';
import { useAppDispatch } from '@/shared/store';
import { subscribeToSessionExpired, baseApi } from '@/shared/api';
import { useNavigate } from 'react-router';
import { routes } from '@/shared/config/routes';
import { AnalyticsEvent, trackEvent } from '@/shared/utils/track-event';

interface SessionExpiryProviderProps {
  children: ReactNode;
}

export function SessionExpiryProvider({
  children,
}: SessionExpiryProviderProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    const handle = () => {
      trackEvent(AnalyticsEvent.SessionExpired);
      dispatch(baseApi.util.resetApiState());
      navigate(routes.login.$buildPath({}), { replace: true });
    };
    const unsubscribe = subscribeToSessionExpired(handle);

    return () => {
      unsubscribe();
    };
  }, [dispatch, navigate]);

  return children;
}
