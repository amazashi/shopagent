import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useAuth } from '@/features/auth/AuthProvider';

export const FeatureParameterContext = createContext<string | null>(null);
const CLEAR_EVENT = 'shopagent:clear-feature-parameters';
const STORAGE_PREFIX = 'shopagent:parameters';

type InitialValue<T> = T | (() => T);

function resolveInitial<T>(initialValue: InitialValue<T>): T {
  return typeof initialValue === 'function'
    ? (initialValue as () => T)()
    : initialValue;
}

function readStoredValue<T>(storageKey: string, initialValue: InitialValue<T>): T {
  if (typeof window === 'undefined') return resolveInitial(initialValue);
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) return resolveInitial(initialValue);
    return JSON.parse(stored) as T;
  } catch {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Storage can be unavailable in restricted browser modes.
    }
    return resolveInitial(initialValue);
  }
}

function getScope(userId?: string) {
  return userId || 'anonymous';
}

function getFeaturePrefix(scope: string, featureCode: string) {
  return `${STORAGE_PREFIX}:${scope}:${featureCode}:`;
}

export function usePersistentFeatureState<T>(
  featureCode: string,
  fieldKey: string,
  initialValue: InitialValue<T>,
): [T, Dispatch<SetStateAction<T>>] {
  const { user } = useAuth();
  const scope = getScope(user?.id);
  const initialRef = useRef(initialValue);
  const storageKey = useMemo(
    () => `${getFeaturePrefix(scope, featureCode)}${fieldKey}`,
    [scope, featureCode, fieldKey],
  );
  const [value, setValue] = useState<T>(() => readStoredValue(storageKey, initialRef.current));

  useEffect(() => {
    setValue(readStoredValue(storageKey, initialRef.current));
  }, [storageKey]);

  useEffect(() => {
    const handleClear = (event: Event) => {
      const detail = (event as CustomEvent<{ scope: string; featureCode: string }>).detail;
      if (detail?.scope === scope && detail.featureCode === featureCode) {
        setValue(resolveInitial(initialRef.current));
      }
    };
    window.addEventListener(CLEAR_EVENT, handleClear);
    return () => window.removeEventListener(CLEAR_EVENT, handleClear);
  }, [scope, featureCode]);

  const setPersistedValue = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      setValue((previous) => {
        const next = typeof action === 'function'
          ? (action as (value: T) => T)(previous)
          : action;
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Keep the form usable even if the browser rejects persistent storage.
        }
        return next;
      });
    },
    [storageKey],
  );

  return [value, setPersistedValue];
}

export function useFeatureParameter<T>(
  fieldKey: string,
  initialValue: InitialValue<T>,
): [T, Dispatch<SetStateAction<T>>] {
  const featureCode = useContext(FeatureParameterContext);
  const state = usePersistentFeatureState(
    featureCode ?? '__missing_feature_scope__',
    fieldKey,
    initialValue,
  );
  if (!featureCode) {
    throw new Error('useFeatureParameter must be used inside FeatureParameterProvider');
  }
  return state;
}

export function useClearFeatureParameters(featureCode: string) {
  const { user } = useAuth();
  const scope = getScope(user?.id);

  return useCallback(() => {
    const prefix = getFeaturePrefix(scope, featureCode);
    try {
      for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
        const key = window.localStorage.key(index);
        if (key?.startsWith(prefix)) window.localStorage.removeItem(key);
      }
    } catch {
      // State listeners below still reset the currently mounted form.
    }
    window.dispatchEvent(
      new CustomEvent(CLEAR_EVENT, { detail: { scope, featureCode } }),
    );
  }, [scope, featureCode]);
}
