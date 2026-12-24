/**
 * Keep this short. Long lists kill usage.
 * Supplies: true = stocked. Checks: true = done / OK before leaving.
 */

export const SUPPLY_ITEMS = [
    { key: 'washingupliquid', label: 'Washing up liquid', group: 'Kitchen' },
    { key: 'dishwashertabs', label: 'Dishwasher tablets', group: 'Kitchen' },
    { key: 'oliveoil', label: 'Olive oil', group: 'Kitchen' },
    { key: 'milk', label: 'Milk', group: 'Kitchen' },
    { key: 'toiletroll', label: 'Toilet roll', group: 'Bathroom and laundry' },
    { key: 'shampoo', label: 'Shampoo', group: 'Bathroom and laundry' },
    { key: 'washingdetergent', label: 'Washing detergent', group: 'Bathroom and laundry' },
    { key: 'logs', label: 'Logs', group: 'Fire and bins' },
    { key: 'matches', label: 'Matches', group: 'Fire and bins' },
    { key: 'binbags', label: 'Bin bags', group: 'Fire and bins' }
];

/** Only the leave-day things people will actually bother with */
export const HOUSE_CHECKS = [
    { key: 'fridgeok', label: 'Fridge cleared' },
    { key: 'dishwasherempty', label: 'Dishwasher emptied' },
    { key: 'binsok', label: 'Bins emptied' }
];

export const SUPPLY_KEYS = SUPPLY_ITEMS.map(i => i.key);
export const CHECK_KEYS = HOUSE_CHECKS.map(i => i.key);

export function supplyLabel(key) {
    return SUPPLY_ITEMS.find(i => i.key === key)?.label || key;
}

export function checkLabel(key) {
    return HOUSE_CHECKS.find(i => i.key === key)?.label || key;
}

export function countMissingSupplies(supplies = {}) {
    return SUPPLY_KEYS.filter(k => supplies[k] !== true).length;
}

export function countFailedChecks(checks = {}) {
    return CHECK_KEYS.filter(k => checks[k] !== true).length;
}
