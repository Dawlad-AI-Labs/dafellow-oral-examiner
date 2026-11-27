import { useEffect, useState } from 'react';

/** Hash routes, so the app works from any static host. */
export const go = (path: string) => { location.hash = path; };
export function useRoute() {
  const read = () => {
    const raw = location.hash.slice(1) || '/';
    const [path, query = ''] = raw.split('?');
    return { path, query: new URLSearchParams(query) };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => { const on = () => setRoute(read()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return route;
}
