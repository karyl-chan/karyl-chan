import { escapeOwnedByTopLayer } from '../lib/top-layer'

type EscapeCallback = () => void

interface StackEntry {
    id: number
    callback: EscapeCallback | null
}

const stacks = new Map<string, StackEntry[]>()
let listenerInstalled = false
let nextId = 0

function ensureListener() {
    if (listenerInstalled) return
    listenerInstalled = true

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return
        // A modal dialog or an auto popover (AppModal, AppPopover, AppMenu) closes itself on Escape; leave
        // the key to the browser so the topmost one closes, not a layer under it.
        if (escapeOwnedByTopLayer()) return

        for (const [, entries] of stacks) {
            // 從頂端往下找第一個有 callback 的
            for (let i = entries.length - 1; i >= 0; i--) {
                const entry = entries[i]
                if (entry?.callback) {
                    e.stopPropagation()
                    e.preventDefault()
                    entry.callback()
                    return
                }
            }
        }
    })
}

/**
 * Escape 管理，給不在 top layer 的自製 overlay（側欄、全螢幕檢視…）。
 *
 * 同一 stack 中按 Escape 只關最頂層那個。AppModal / AppPopover / AppMenu 走原生 `<dialog>` 與
 * `popover`，由瀏覽器處理 Escape，不在這個 stack 裡；它們開著時這裡不搶 Escape。
 *
 * @param target - stack 分組 key（通常為 'overlay'）
 */
export const useEscapeStack = (target = 'overlay') => {
    if (!stacks.has(target)) {
        stacks.set(target, [])
    }

    const id = ++nextId
    const stack = stacks.get(target)!

    /**
     * 註冊到 stack，提供 escape callback。
     * 傳入 null 表示佔位但不響應 Escape（如 closeOnEscape: false 的 overlay）。
     */
    const register = (callback: EscapeCallback | null) => {
        // 避免重複註冊
        if (stack.some(e => e.id === id)) return
        stack.push({ id, callback })
        ensureListener()
    }

    /** 從 stack 移除 */
    const unregister = () => {
        const idx = stack.findIndex(e => e.id === id)
        if (idx !== -1) stack.splice(idx, 1)
    }

    /** 目前 stack 中的註冊數量 */
    const getStackSize = () => stack.length

    return {
        register,
        unregister,
        getStackSize,
    }
}
