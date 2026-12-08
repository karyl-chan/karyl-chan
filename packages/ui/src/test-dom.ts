/** `N` of `T`, as a tuple. */
type Tuple<T, N extends number, R extends T[] = []> = R['length'] extends N ? R : Tuple<T, N, [...R, T]>;

/**
 * The first `count` items of a list, typed as exactly that many, so a test can destructure what it found
 * under `noUncheckedIndexedAccess`. A test fails here, by name, when the list is shorter.
 */
export function take<T, N extends number>(list: ArrayLike<T>, count: N): Tuple<T, N> {
    if (list.length < count) throw new Error(`Expected at least ${count} items, found ${list.length}`);
    return Array.from(list).slice(0, count) as Tuple<T, N>;
}
