import { Navigate, useLocation } from 'react-router-dom';

export interface RedirectKeepSearchProps {
  to: string;
}

/**
 * Single-hop redirect that preserves incoming query params & hash,
 * merging with the target's own query params (target params win on conflict).
 */
export function RedirectKeepSearch({ to }: RedirectKeepSearchProps) {
  const location = useLocation();
  const [targetPath, targetSearch = ''] = to.split('?');

  const merged = new URLSearchParams(location.search);
  const targetParams = new URLSearchParams(targetSearch);
  for (const [key, value] of targetParams.entries()) {
    merged.set(key, value);
  }

  const searchStr = merged.toString();
  const finalTo = `${targetPath}${searchStr ? `?${searchStr}` : ''}${location.hash}`;

  return <Navigate to={finalTo} replace />;
}
