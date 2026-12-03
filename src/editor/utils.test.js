import { describe, expect, test } from '@jest/globals';

import { renderDropdown, supportsHaDropdown } from './utils.js';

// Home Assistant 2026.12 removed every mwc-* element, so the menu must be
// built from ha-dropdown and ha-dropdown-item whether or not the frontend has
// registered ha-dropdown yet. Nothing registers ha-dropdown in this suite, so
// the feature detection this replaces answered false here and rendered
// mwc-list-item.

// The static markup of a lit template and of every template nested in it.
function markupOf(value) {
    if (Array.isArray(value)) return value.map(markupOf).join('');
    if (value && Array.isArray(value.strings)) {
        return value.strings.join('') + markupOf(value.values);
    }
    return '';
}

describe('renderDropdown', () => {
    const menu = () => renderDropdown({
        trigger: 'trigger',
        items: [
            { type: 'item', icon: 'mdi:arrow-up', label: 'Up', onClick: () => {} },
            { type: 'divider' },
            { type: 'checkbox', icon: 'mdi:check', label: 'Sorted', checked: true, onClick: () => {} },
            { type: 'item', label: 'Delete', variant: 'danger', disabled: true, onClick: () => {} },
        ],
    });

    test('ha-dropdown is taken as supported without asking the registry', () => {
        expect(globalThis.customElements?.get?.('ha-dropdown')).toBeUndefined();
        expect(supportsHaDropdown()).toBe(true);
    });

    test('builds the menu from ha-dropdown elements', () => {
        const markup = markupOf(menu());

        expect(markup).toContain('<ha-dropdown>');
        expect(markup.match(/<ha-dropdown-item/g)).toHaveLength(3);
        expect(markup).toContain('<wa-divider');
        expect(markup).toContain('slot="icon"');
    });

    test('renders none of the elements Home Assistant 2026.12 removed', () => {
        const markup = markupOf(menu());

        expect(markup).not.toMatch(/mwc-/);
        expect(markup).not.toContain('ha-button-menu');
        expect(markup).not.toContain('slot="graphic"');
    });
});
