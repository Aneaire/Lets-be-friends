import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = readFileSync(join(process.cwd(), 'src', 'app', 'onboarding.tsx'), 'utf8')

describe('onboarding goal copy', () => {
  it('labels the two goal paths as Rent a Friend / Service and Create an account and earn', () => {
    expect(source).toContain('label="Rent a Friend / Service"')
    expect(source).toContain('label="Create an account and earn"')
    expect(source).not.toContain('label="Find a Companion"')
    expect(source).not.toContain('label="Become a Companion"')
  })

  it('shows the public bio field on the name step for both paths', () => {
    expect(source).toContain('Tell me about yourself, required')
    expect(source).not.toContain("goal !== 'companion' ? <View style={styles.fieldGroup}>")
    expect(source).toContain('onChangeText={setBio}')
  })

  it('lets the member drop a pin on the map as well as use device location', () => {
    expect(source).toContain('pinMode')
    expect(source).toContain('onPickLocation=')
  })
})
