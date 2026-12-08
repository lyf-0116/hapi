'use strict';

const internals = {};


exports.mergeChain = function (chain) {

    let merged = {};
    for (const layer of chain) {
        if (layer && typeof layer === 'object') {
            merged = internals.mergeObject(merged, layer, true);
        }
    }

    return merged;
};


internals.mergeObject = function (base, source, isRoot) {

    const result = { ...base };

    for (const key of Object.keys(source)) {
        const sourceValue = source[key];
        if (sourceValue === undefined) {
            continue;
        }

        const baseValue = result[key];
        if (isRoot && key === 'bind') {
            result[key] = internals.mergeBind(baseValue, sourceValue);
            continue;
        }

        if (internals.isPlainObject(baseValue) && internals.isPlainObject(sourceValue)) {
            result[key] = internals.mergeObject(baseValue, sourceValue, false);
        }
        else {
            result[key] = sourceValue;
        }
    }

    return result;
};


internals.mergeBind = function (base, source) {

    if (base === undefined || base === null) {
        return source;
    }

    if (source === undefined || source === null || typeof source !== 'object') {
        return source;
    }

    if (base === source ||
        !internals.isPlainObject(base) ||
        !internals.isPlainObject(source)) {

        return source;
    }

    return { ...base, ...source };
};


internals.isPlainObject = function (value) {

    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }

    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
};
