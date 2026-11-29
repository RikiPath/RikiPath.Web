import { createContext, useContext } from 'react';

export const SessionDetailModalContext = createContext(null);

export function useSessionDetailModal() {
  return useContext(SessionDetailModalContext) || { openSessionDetail: () => false };
}
