// =============================================================================
// domSafety.ts — Defense-in-depth protection against external DOM mutations
// (e.g. Chrome Google Translate wrapping text nodes in <font>, DeepL, Grammarly,
// or corporate browser extensions causing React 19 `NotFoundError: removeChild`).
// =============================================================================

const INSTALLED_FLAG = '__ariasDomSafetyInstalled';

export interface NodeLike {
    parentNode?: NodeLike | null;
    removeChild: (child: any) => any;
    insertBefore: (newNode: any, referenceNode: any) => any;
}

export interface NodeCtorLike {
    prototype: NodeLike & Record<string, any>;
}

/**
 * Patches Node.prototype.removeChild and Node.prototype.insertBefore so that
 * if a browser translator or extension moves/wraps a React-managed node outside
 * its expected parent, React recovers cleanly instead of crashing the whole app
 * with `NotFoundError: Failed to execute 'removeChild' on 'Node'`.
 */
export function installDomMutationSafety(
    NodeCtor: NodeCtorLike | null = typeof Node !== 'undefined' ? (Node as unknown as NodeCtorLike) : null
): boolean {
    if (!NodeCtor || !NodeCtor.prototype) return false;
    const proto = NodeCtor.prototype;
    if (proto[INSTALLED_FLAG]) return false;

    const origRemoveChild = proto.removeChild;
    const origInsertBefore = proto.insertBefore;

    if (typeof origRemoveChild === 'function') {
        proto.removeChild = function patchedRemoveChild<T extends NodeLike>(this: NodeLike, child: T): T {
            if (child && child.parentNode !== this) {
                if (typeof console !== 'undefined' && console.warn) {
                    console.warn(
                        '[DOMSafety] Skipped mismatched removeChild (external browser translator or extension mutated DOM).'
                    );
                }
                return child;
            }
            return origRemoveChild.call(this, child);
        };
    }

    if (typeof origInsertBefore === 'function') {
        proto.insertBefore = function patchedInsertBefore<T extends NodeLike>(
            this: NodeLike,
            newNode: T,
            referenceNode: NodeLike | null
        ): T {
            if (referenceNode && referenceNode.parentNode !== this) {
                if (typeof console !== 'undefined' && console.warn) {
                    console.warn(
                        '[DOMSafety] Skipped mismatched insertBefore (external browser translator or extension mutated DOM).'
                    );
                }
                return newNode;
            }
            return origInsertBefore.call(this, newNode, referenceNode);
        };
    }

    Object.defineProperty(proto, INSTALLED_FLAG, {
        value: true,
        enumerable: false,
        configurable: false,
    });
    return true;
}

export function isStaleChunkError(error: unknown): boolean {
    const msg = String((error as any)?.message || error || '');
    return (
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('error loading dynamically imported module') ||
        msg.includes('ChunkLoadError') ||
        msg.includes('Loading chunk') ||
        msg.includes('Loading CSS chunk')
    );
}

export function isExternalDomMutationError(error: unknown): boolean {
    const msg = String((error as any)?.message || error || '');
    const name = String((error as any)?.name || '');
    return (
        name === 'NotFoundError' ||
        /NotFoundError/i.test(msg) ||
        /removeChild|insertBefore/i.test(msg) ||
        /not a child of this node|no es un hijo de este nodo/i.test(msg)
    );
}
