import { useEffect, useRef } from 'react';
import type { CharacterProfile } from '../types';
import { NEST_VISIT_EVENT, syncNestVisits } from '../utils/nestVisit';

// Checking for a return only reads the local schedule and a prepared result.
// Opening the app, leaving a trace and waking the phone never start generation.
export function useNestVisitDelivery(characters: CharacterProfile[], isDataLoaded: boolean) {
    const people = useRef(characters);
    people.current = characters;
    useEffect(() => {
        if (!isDataLoaded) return;
        const check = () => { void syncNestVisits(people.current); };
        const visible = () => { if (!document.hidden) check(); };
        check();
        const interval = window.setInterval(check, 60_000);
        window.addEventListener(NEST_VISIT_EVENT, check);
        window.addEventListener('pageshow', check);
        document.addEventListener('visibilitychange', visible);
        return () => {
            clearInterval(interval);
            window.removeEventListener(NEST_VISIT_EVENT, check);
            window.removeEventListener('pageshow', check);
            document.removeEventListener('visibilitychange', visible);
        };
    }, [isDataLoaded]);
}
