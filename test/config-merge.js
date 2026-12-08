'use strict';

const Code = require('@hapi/code');
const Lab = require('@hapi/lab');
const ConfigMerge = require('../lib/config-merge');


const { describe, it } = exports.lab = Lab.script();
const expect = Code.expect;


describe('Config merge', () => {

    it('returns an empty object for an empty chain', () => {

        expect(ConfigMerge.mergeChain([])).to.equal({});
    });

    it('ignores non-object layers and undefined values', () => {

        const schema = { validate: () => {} };
        const merged = ConfigMerge.mergeChain([
            null,
            'defaults',
            42,
            { name: 'base', missing: undefined, schema },
            { name: 'override', added: true, missing: undefined }
        ]);

        expect(merged).to.equal({ name: 'override', added: true, schema });
        expect(merged.schema).to.equal(schema);
    });

    it('merges plain configuration maps by key with higher layers winning', () => {

        const queryDefault = { page: 1, size: 20 };
        const queryRoute = { size: 50, routeId: 'x' };
        const merged = ConfigMerge.mergeChain([
            { validate: { query: queryDefault, options: { abortEarly: false } } },
            { validate: { query: queryRoute, options: { stripUnknown: true } } }
        ]);

        expect(merged.validate.query).to.equal({ page: 1, size: 50, routeId: 'x' });
        expect(merged.validate.options).to.equal({ abortEarly: false, stripUnknown: true });
        expect(queryDefault).to.equal({ page: 1, size: 20 });
        expect(queryRoute).to.equal({ size: 50, routeId: 'x' });
    });

    it('preserves null-prototype objects and replaces non-plain leaves', () => {

        const joiSchema = { isJoi: true, validate() {} };
        const customValidator = function () {};
        const arrayValue = ['a', 'b'];
        const nullPrototypeRules = Object.assign(Object.create(null), { nested: { keep: true } });
        const merged = ConfigMerge.mergeChain([
            { rules: nullPrototypeRules, query: { default: joiSchema }, list: arrayValue },
            { rules: { added: true }, query: { route: customValidator }, list: ['c'], classValue: new Date() }
        ]);

        expect(merged.rules).to.equal({ nested: { keep: true }, added: true });
        expect(Object.getPrototypeOf(merged.rules)).to.equal(Object.prototype);
        expect(Object.getPrototypeOf(nullPrototypeRules)).to.equal(null);
        expect(merged.rules.nested).to.equal({ keep: true });
        expect(merged.query).to.equal({ default: joiSchema, route: customValidator });
        expect(merged.list).to.equal(['c']);
        expect(merged.classValue).to.be.an.instanceof(Date);
    });

    it('replaces arrays and null values when a higher layer provides them', () => {

        const merged = ConfigMerge.mergeChain([
            { cors: { origin: ['https://default.example'], maxAge: 600 }, validate: { query: { page: 1 } } },
            { cors: { origin: ['https://route.example'] }, validate: { query: null } }
        ]);

        expect(merged.cors.origin).to.equal(['https://route.example']);
        expect(merged.cors.maxAge).to.equal(600);
        expect(merged.validate.query).to.equal(null);
    });

    it('keeps a single bind context by reference', () => {

        const bind = { service: { ready: true } };
        const merged = ConfigMerge.mergeChain([{ files: { relativeTo: '.' } }, { bind }]);

        expect(merged.bind).to.shallow.equal(bind);
    });

    it('combines bind keys from default and route layers', () => {

        const defaultBind = { userService: {}, orderService: {} };
        const routeBind = { routeService: {} };
        const merged = ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: routeBind }]);

        expect(Object.keys(merged.bind).sort()).to.equal(['orderService', 'routeService', 'userService']);
        expect(merged.bind.userService).to.equal(defaultBind.userService);
        expect(merged.bind.routeService).to.equal(routeBind.routeService);
        expect(defaultBind).to.equal({ userService: {}, orderService: {} });
        expect(routeBind).to.equal({ routeService: {} });
    });

    it('combines plain bind maps and replaces non-plain or primitive bind values', () => {

        const defaultBind = { userService: {}, orderService: {} };
        const routeBind = { routeService: {} };

        expect(ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: routeBind }]).bind)
            .to.equal({ userService: defaultBind.userService, orderService: defaultBind.orderService, routeService: routeBind.routeService });
        expect(ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: defaultBind }]).bind)
            .to.shallow.equal(defaultBind);

        const classBind = new Date();
        expect(ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: classBind }]).bind)
            .to.shallow.equal(classBind);
        expect(ConfigMerge.mergeChain([{ bind: classBind }, { bind: routeBind }]).bind)
            .to.shallow.equal(routeBind);
        expect(ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: null }]).bind).to.equal(null);
        expect(ConfigMerge.mergeChain([{ bind: defaultBind }, { bind: 'replacement' }]).bind)
            .to.equal('replacement');
        expect(ConfigMerge.mergeChain([{ bind: null }, { bind: routeBind }]).bind)
            .to.shallow.equal(routeBind);
    });
});
