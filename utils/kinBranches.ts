import type { CharacterProfile } from '../types';
import { readKinCircle, saveKinCircle, type KinBranchApp, type KinCircle, type KinContact } from './kinCircle';
import type { SparkFriend } from './sparkSpaces';

/** A branch is never inferred from a matching name. The kin ID is the only
 * identity that can connect the address book to an ins or Moments roster. */
export type KinBranchSource = KinBranchApp;
export type KinBranchCandidate = Pick<KinContact, 'id' | 'name' | 'relation' | 'bio' | 'known' | 'knowledge' | 'avatar'> & {
    selected: boolean;
};

export async function kinBranchCandidates(ownerId: string, source: KinBranchSource): Promise<KinBranchCandidate[]> {
    const circle = await readKinCircle(ownerId);
    return circle.contacts.filter(c => !c.promotedId).map(c => ({
        id: c.id,
        name: c.name,
        relation: c.relation,
        bio: c.bio,
        known: c.known,
        knowledge: c.knowledge,
        avatar: c.avatar,
        selected: c.branches?.[source] === true,
    }));
}

/** Save only the explicitly checked branch flags. Other contacts, memories,
 * messages and social links are copied unchanged by saveKinCircle. */
export async function saveKinBranchSelection(
    ownerId: string,
    source: KinBranchSource,
    selectedIds: readonly string[],
): Promise<KinCircle> {
    const circle = await readKinCircle(ownerId);
    const selected = new Set(selectedIds);
    const known = new Set(circle.contacts.map(c => c.id));
    for (const id of selected) if (!known.has(id)) throw new Error('亲友关联已变化，请重新打开');
    const next = {
        ...circle,
        contacts: circle.contacts.map(c => !c.promotedId && (selected.has(c.id) || c.branches?.[source] === true)
            ? { ...c, branches: { ...c.branches, [source]: selected.has(c.id) } }
            : c),
    };
    return saveKinCircle(next);
}

/** Non-destructive projection for a branch app. Existing manually edited
 * Spark/Moments rows remain untouched. A selected kin contact is appended once
 * with its stable kinId, so later updates can be offered explicitly. */
export function projectKinBranchFriends(
    current: readonly SparkFriend[] | undefined,
    contacts: readonly KinContact[],
    source: KinBranchSource,
): SparkFriend[] {
    const contactIds = new Set(contacts.map(c => c.id));
    // Keep a linked friend while either branch is enabled. The shared
    // sparkFriends snapshot is used by both apps, so unchecking one branch
    // must not erase a contact that remains enabled in the other app.
    const active = new Set(contacts.filter(c => !c.promotedId && (c.branches?.ins === true || c.branches?.moments === true)).map(c => c.id));
    // A branch entry created by this projection can be removed when its
    // explicit checkbox is cleared. Hand-written friends remain untouched.
    const output = (current || []).filter(friend => !(friend.kinId && contactIds.has(friend.kinId) && !active.has(friend.kinId))).map(friend => {
        const contact = friend.kinId ? contacts.find(c => c.id === friend.kinId) : undefined;
        if (!contact || contact.promotedId) return friend;
        const kinSources = [...new Set([
            ...(contact.branches?.ins ? ['ins'] as const : []),
            ...(contact.branches?.moments ? ['moments'] as const : []),
        ])];
        if (!kinSources.length) return friend;
        return {
            ...friend,
            name: contact.name,
            description: [contact.relation, contact.bio].filter(Boolean).join(' · ').slice(0, 2000),
            knowledge: contact.knowledge,
            kinSources,
        };
    });
    const linked = new Set(output.map(f => f.kinId).filter((id): id is string => !!id));
    const names = new Set(output.map(f => f.name.normalize('NFKC').trim().toLowerCase()));
    for (const contact of contacts) {
        // A same-name legacy branch is left untouched. The user can edit it
        // and explicitly assign the kinId instead of silently merging people.
        if (contact.promotedId || contact.branches?.[source] !== true || linked.has(contact.id)
            || names.has(contact.name.normalize('NFKC').trim().toLowerCase())) continue;
    output.push({
            name: contact.name,
            description: [contact.relation, contact.bio].filter(Boolean).join(' · ').slice(0, 2000),
            knowledge: contact.knowledge,
            kinId: contact.id,
            kinSources: [source],
        });
        linked.add(contact.id);
        names.add(contact.name.normalize('NFKC').trim().toLowerCase());
    }
    return output;
}

export function kinBranchLabel(source: KinBranchSource) {
    return source === 'ins' ? 'ins' : '朋友圈';
}
