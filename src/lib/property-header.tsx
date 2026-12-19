import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type PropertyHeaderInfo = {
  status: string;
  price: string;
  onEnquire: () => void;
};

type PropertyHeaderContextValue = {
  info: PropertyHeaderInfo | null;
  setPropertyHeader: (info: PropertyHeaderInfo | null) => void;
};

const PropertyHeaderContext = createContext<PropertyHeaderContextValue | null>(null);

export const PropertyHeaderProvider = ({ children }: { children: ReactNode }) => {
  const [info, setInfo] = useState<PropertyHeaderInfo | null>(null);
  const setPropertyHeader = useCallback((next: PropertyHeaderInfo | null) => {
    setInfo(next);
  }, []);

  return (
    <PropertyHeaderContext.Provider value={{ info, setPropertyHeader }}>
      {children}
    </PropertyHeaderContext.Provider>
  );
};

export const usePropertyHeader = () => {
  const ctx = useContext(PropertyHeaderContext);
  if (!ctx) {
    throw new Error('usePropertyHeader must be used within a PropertyHeaderProvider');
  }
  return ctx;
};
