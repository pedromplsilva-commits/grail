import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatOf } from '../src/matching/format.ts';

const id = (title: string): string | null => formatOf(title)?.id ?? null;

describe('reading the product format out of a retailer title', () => {
  describe('titles taken verbatim from continente.pt', () => {
    const cases: Array<[string, string | null]> = [
      ['Pokémon - Cartas TCG - Pitch Black Elite Trainer Box', 'etb'],
      ['Pokémon - Cartas TCG - Chaos Rising Elite Trainer Box', 'etb'],
      ['Pokémon - Cartas TCG - Chaos Rising Premium Checklane Blister', 'premium-checklane'],
      ['Pokémon - Cartas TCG - Pitch Black Premium Checklane', 'premium-checklane'],
      ['Pokémon - Cartas TCG - Pitch Black Ckecklane Blister', 'checklane'],
      ['Pokémon - Cartas TCG Chaos Rising Checklane Blister', 'checklane'],
      ['Pokémon - Cartas TCG - Pitch Black Pack 3 Blisters', 'multi-blister'],
      ['Pokémon - Cartas TCG - Mega Greninja Ex Premium Collection Box', 'premium-collection'],
      ['Pokémon - Cartas TCG Mega Clefable ex Tin', 'tin'],
      ['Pokémon - Cartas TCG Mini Latas', 'mini-tin'],
      ['Pokémon - Cartas TCG Mega Evolution Perfect Order Blister', 'blister'],
      ['Pokémon - Cartas TCG - Chaos Rising Boosters', 'booster'],
      ['Pokémon - Cartas TCG Pitch Black Booster', 'booster'],
      ['Pokémon – Cartas TCG: Booster Perfect Order', 'booster'],
      ['Pokémon - Cartas TCG Booster Abyss Eye - Versão Japonesa', 'booster'],
      ['Pokémon - Cartas TCG Nihil Zero Pack - Versão Japonesa', 'pack'],
      // Names a set and nothing about the packaging.
      ['Pokémon - Cartas TCG Anciet Roar - Versão Japonesa', null],
      ['Pokémon - Cartas TCG Battle Partners - Versão Japonesa', null],
    ];

    for (const [title, expected] of cases) {
      it(`${title} -> ${expected ?? 'no format'}`, () => {
        assert.equal(id(title), expected);
      });
    }
  });

  describe('the orderings that would silently mis-file a product', () => {
    it('reads Premium Checklane Blister as premium, not as plain checklane or a bare blister', () => {
      assert.equal(id('Chaos Rising Premium Checklane Blister'), 'premium-checklane');
    });

    it('keeps the premium and regular checklane apart — they are different products at different prices', () => {
      assert.notEqual(id('Pitch Black Premium Checklane'), id('Pitch Black Ckecklane Blister'));
    });

    it('reads Pack 3 Blisters as a multi-pack, not as a blister and not as a bare pack', () => {
      assert.equal(id('Pitch Black Pack 3 Blisters'), 'multi-blister');
    });

    it('reads a Booster Box as a box, not as a booster — one is 36 of the other', () => {
      assert.equal(id('Pitch Black Booster Box'), 'booster-box');
      assert.notEqual(id('Pitch Black Booster Box'), id('Pitch Black Booster'));
    });

    it('reads a Mini Tin as its own thing rather than as a tin', () => {
      assert.equal(id('Pokémon Mini Latas'), 'mini-tin');
      assert.notEqual(id('Pokémon Mini Latas'), id('Mega Clefable ex Tin'));
    });
  });

  describe('spelling and wording drift between shops', () => {
    it("tolerates continente's own Ckecklane typo and the correct spelling as one format", () => {
      assert.equal(id('Pitch Black Ckecklane Blister'), id('Pitch Black Checklane Blister'));
    });

    it('merges singular and plural boosters', () => {
      assert.equal(id('Chaos Rising Boosters'), id('Chaos Rising Booster'));
    });

    it('merges the two ways shops write a premium checklane', () => {
      assert.equal(id('Premium Checklane'), id('Premium Checklane Blister'));
    });

    it('merges ETB with the spelled-out name', () => {
      assert.equal(id('Pitch Black ETB'), id('Pitch Black Elite Trainer Box'));
    });

    it('reads Portuguese latas as tins', () => {
      assert.equal(id('Pokémon Lata Mega Charizard'), 'tin');
    });
  });

  describe('flagging the guess', () => {
    it('marks a bare Pack unconfident, because it means different things on different shelves', () => {
      assert.equal(formatOf('Nihil Zero Pack')?.confident, false);
    });

    it('is confident about a format word that can only mean one thing', () => {
      assert.equal(formatOf('Pitch Black Elite Trainer Box')?.confident, true);
      assert.equal(formatOf('Pitch Black Ckecklane Blister')?.confident, true);
    });
  });
});
