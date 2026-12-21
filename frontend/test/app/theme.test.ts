import { describe, expect, it } from 'vitest'
import { theme } from '#src/app/theme.ts'

// The app uses MUI's default theme on purpose (the guide says not to
// over-polish visuals). These checks pin that choice: a change to the theme
// should be deliberate and show up here.
describe('theme', () => {
  it("is MUI's light theme with its default primary color and 8px spacing", () => {
    expect(theme.palette.mode).toBe('light')
    expect(theme.palette.primary.main).toBe('#1976d2')
    expect(theme.spacing(2)).toBe('16px')
  })
})
