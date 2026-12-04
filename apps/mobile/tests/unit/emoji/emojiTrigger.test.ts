import { EmojiTrigger } from '@/features/emoji/EmojiTrigger'

describe('emoji trigger', () => {
  it('stays a neutral tool with the Add emoji label', () => {
    const trigger = EmojiTrigger({ onPress: jest.fn() })
    expect(trigger.props.label).toBe('Add emoji')
    expect(trigger.props.icon).toBe('happy-outline')
    expect(trigger.props.tone).toBe('neutral')
    expect(trigger.props.disabled).toBe(false)
  })

  it('can be disabled while a field is busy', () => {
    expect(EmojiTrigger({ onPress: jest.fn(), disabled: true }).props.disabled).toBe(true)
  })
})
