import { configureStore } from '@reduxjs/toolkit'
import { api } from '../api/api.ts'

// A factory instead of a singleton so every test gets an isolated cache.
export function makeStore() {
  return configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(api.middleware),
  })
}

export type AppStore = ReturnType<typeof makeStore>
export type RootState = ReturnType<AppStore['getState']>
