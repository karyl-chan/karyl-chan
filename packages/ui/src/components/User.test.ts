import { describe, it, expect } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import UserAvatar from './UserAvatar.vue';
import UserItem from './UserItem.vue';
import UnreadPill from './UnreadPill.vue';

const ANIMATED = 'https://cdn.discordapp.com/avatars/1/a_abc.webp?size=64';

describe('UserAvatar', () => {
    it('shows the first grapheme as the fallback without a picture', () => {
        const w = mount(UserAvatar, { props: { name: '😀 smile', size: 24 } });
        expect(w.find('.avatar-image').exists()).toBe(false);
        expect(w.find('.avatar-fallback').text()).toBe('😀');
        expect((w.element as HTMLElement).style.getPropertyValue('--avatar-size')).toBe('24px');
    });

    it('swaps to the animated frame on hover only in hover mode', async () => {
        const w = mount(UserAvatar, { props: { src: ANIMATED, name: 'A', animate: 'hover' } });
        const img = () => w.find('img').attributes('src');
        expect(img()).toBe(ANIMATED);
        await w.trigger('mouseenter');
        expect(img()).toContain('animated=true');
        await w.trigger('mouseleave');
        expect(img()).toBe(ANIMATED);
    });

    it('keeps the fallback until the picture loads, and again if it fails', async () => {
        const w = mount(UserAvatar, { props: { src: 'https://example.test/a.png', name: 'Bo' } });
        expect(w.find('.avatar-fallback').exists()).toBe(true);
        await w.find('img').trigger('load');
        expect(w.find('.avatar-fallback').exists()).toBe(false);

        await w.setProps({ src: 'https://example.test/b.png' });
        await w.find('img').trigger('error');
        await nextTick();
        expect(w.find('img').exists()).toBe(false);
        expect(w.find('.avatar-fallback').text()).toBe('B');
    });

    it('is decorative without alt and a named image with it', () => {
        expect(mount(UserAvatar, { props: { name: 'A' } }).attributes('aria-hidden')).toBe('true');
        const named = mount(UserAvatar, { props: { name: 'A', alt: 'Alice' } });
        expect(named.attributes('role')).toBe('img');
        expect(named.attributes('aria-label')).toBe('Alice');
    });
});

describe('UserItem', () => {
    it('is a button row that emits click unless disabled', async () => {
        const w = mount(UserItem, { props: { name: 'Alice', interactive: true, active: true } });
        const row = w.find('.list-row');
        expect(row.element.tagName).toBe('BUTTON');
        expect(row.attributes('aria-current')).toBe('true');
        await row.trigger('click', { ctrlKey: true });
        expect(w.emitted('click')).toHaveLength(1);
        const [event] = w.emitted<[MouseEvent]>('click')![0]!;
        expect(event).toBeInstanceOf(MouseEvent);
        expect(event.ctrlKey).toBe(true);

        await w.setProps({ disabled: true });
        await row.trigger('click');
        expect(w.emitted('click')).toHaveLength(1);
    });
});

describe('UnreadPill', () => {
    it('renders nothing at zero and caps at 99+', async () => {
        const w = mount(UnreadPill, { props: { count: 0 } });
        expect(w.find('.badge').exists()).toBe(false);
        await w.setProps({ count: 7 });
        expect(w.find('.badge').text()).toBe('7');
        await w.setProps({ count: 120 });
        expect(w.find('.badge').text()).toBe('99+');
    });
});
