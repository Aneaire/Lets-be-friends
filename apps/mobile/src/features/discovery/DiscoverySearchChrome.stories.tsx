import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, within } from 'storybook/test'
import { StyleSheet, View } from 'react-native'

import { SearchField } from '@/design-system/molecules/SearchField'
import { defaultDiscoveryFilters } from '@/data/discovery'

import { ActiveFilterTokens } from './ActiveFilterTokens'
import { CategorySuggestionRows } from './CategorySuggestionRows'

const ignore = () => undefined

function SearchChromeStory() {
  return (
    <View style={styles.stack}>
      <SearchField label="Search people" value="sight" onChange={ignore} placeholder="Search names, Strengths, or interests" />
      <CategorySuggestionRows
        suggestions={[
          { category: 'Sightseeing', count: 2 },
          { category: 'Wellness', count: 1 },
        ]}
        onSelect={ignore}
      />
      <ActiveFilterTokens
        filters={{ ...defaultDiscoveryFilters, category: 'Sightseeing', mode: 'in_person' }}
        onChange={ignore}
      />
    </View>
  )
}

const meta = {
  title: 'Mobile/Features/Discovery/Search chrome',
  globals: { viewport: { value: 'mobileDefault', isRotated: false } },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => <SearchChromeStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Sightseeing, 2 people' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Remove Sightseeing filter' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Remove In person filter' })).toBeVisible()
  },
}

export const Narrow320: Story = {
  globals: { viewport: { value: 'mobileSmall', isRotated: false } },
  render: () => <SearchChromeStory />,
}

const styles = StyleSheet.create({
  stack: { gap: 12, padding: 16 },
})
