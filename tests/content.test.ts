import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importDeck } from '../src/importDeck'
import { base, draw, expansions } from '../supabase/functions/_shared/content'
import { categories, events } from '../supabase/functions/_shared/config'

// Synthetic text only. This fixture never depends on a user's private files.
function fixture() {
  return {
    pack_id: 'stock_private_v1',
    title: 'Import test',
    source_author: 'Gregory Stock',
    questions: Array.from({ length: 217 }, (_, index) => {
      const id = 'STOCK-' + String(index + 1).padStart(3, '0')
      return {
        id,
        source_number: index + 1,
        text: '  Test   ' + index + ' ?',
        follow_up_id: index < 50 ? id + '-F' : null,
        follow_up_text: index < 50 ? 'First test? Second test' : null,
      }
    }),
  }
}

test('the local importer validates identities and preserves one-to-many follow-ups', () => {
  const input = fixture()
  const questions = importDeck(input).questions
  assert.equal(questions.length, 217)
  assert.equal(questions[0].text, 'Test 0?')
  assert.deepEqual(questions[0].followups, ['First test?', 'Second test?'])
  assert.equal(questions.filter((q) => q.eligible_events.includes(events.hidden)).length, 50)
  for (const q of questions) {
    assert(categories.includes(q.category))
    assert(['light', 'medium', 'intense'].includes(q.intensity))
    assert.equal(q.choices.length === 2, q.eligible_events.includes(events.cross))
    assert.equal(q.eligible_events.includes(events.hidden), Boolean(q.followUpId))
  }
  input.questions[0].follow_up_id = 'STOCK-002-F'
  assert.throws(() => importDeck(input), /Invalid follow-up link/)
  assert.throws(() => importDeck({ ...fixture(), source_author: '' }))
  assert.throws(() => importDeck({ ...fixture(), questions: [] }))
  const duplicate = fixture()
  duplicate.questions[110].id = duplicate.questions[111].id
  assert.throws(() => importDeck(duplicate))
})

test('every shipped card has a distinct identity and valid options for all its events', () => {
  const cards = [base, ...expansions].flatMap((p) => p.questions)
  assert.equal(cards.length, new Set(cards.map((q) => q.id)).size)
  // Two original dilemmas share a short stem, but offer entirely different choices.
  const signature = cards.map((q) =>
    [q.text, ...q.choices.slice().sort()].join('|').trim().toLowerCase(),
  )
  assert.equal(cards.length, new Set(signature).size)
  for (const q of cards) {
    assert(q.source && q.packId && q.text && q.eligible_events.length)
    assert(q.choices.every((v) => v.trim()))
    assert.equal(q.choices.length, new Set(q.choices).size)
    if (
      [events.eye, events.dispute, events.mirrors].some((kind) => q.eligible_events.includes(kind))
    )
      assert([2, 3].includes(q.choices.length))
    if (q.eligible_events.includes(events.cross)) assert.equal(q.choices.length, 2)
    if (q.eligible_events.includes(events.hidden))
      assert(q.followups.length && q.followups.every((v) => v.trim()))
    if (q.eligible_events.includes(events.altar)) assert(q.text.includes('{player}'))
  }
  const brutal = base.questions.filter((q) => q.eligible_events.includes(events.altar) && q.brutal)
  assert(brutal.length >= 12 && brutal.length <= 16)
})

test('the wildcard can draw fresh questions from other categories without breaking eye eligibility', () => {
  for (const kind of ['ordinary', 'eye'] as const) {
    const seen = base.questions.filter((q) => q.category === 'Anything Goes').map((q) => q.id)
    const card = draw([base], kind, 'Anything Goes', 0, false, seen, () => 0.5)
    assert.notEqual(card.category, 'Anything Goes')
    assert(card.eligible_events.includes(events[kind]))
  }
})
