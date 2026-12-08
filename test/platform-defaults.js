'use strict';

const Code = require('@hapi/code');
const Hapi = require('..');
const Joi = require('joi');
const Lab = require('@hapi/lab');


const { describe, it } = exports.lab = Lab.script();
const expect = Code.expect;

const ROUTE_COUNT = 200;


const defaultBind = {
    userService: { name: 'users' },
    orderService: { name: 'orders' },
    traceLogger: { name: 'trace' }
};

const defaultQuery = {
    page: Joi.number().integer().min(1).default(1).messages({ 'number.base': '页码必须是数字' }),
    pageSize: Joi.number().integer().min(1).max(100).default(20),
    keyword: Joi.string().allow('').max(100)
};

const defaultCors = {
    origin: ['https://platform.example'],
    maxAge: 600,
    headers: ['Content-Type'],
    additionalHeaders: ['X-Platform-Key'],
    exposedHeaders: ['X-Request-Id'],
    additionalExposedHeaders: ['X-Trace-Id']
};


describe('Platform route defaults', () => {

    it('keeps plugin defaults when routes add their own keys and keeps CORS preflight and responses aligned', async () => {

        const server = Hapi.server({
            host: '127.0.0.1',
            port: 0,
            routes: {
                bind: defaultBind,
                validate: {
                    validator: Joi,
                    query: defaultQuery,
                    options: { abortEarly: false },
                    failAction: (request, h, error) => error
                },
                response: {
                    modify: true,
                    schema: Joi.object({
                        code: Joi.number().required(),
                        data: Joi.any(),
                        requestId: Joi.string().required()
                    }),
                    options: { stripUnknown: true }
                },
                cors: defaultCors
            }
        });

        await server.register({
            name: 'platform-defaults',
            register(pluginServer) {

                pluginServer.bind(defaultBind);

                for (let i = 0; i < ROUTE_COUNT; ++i) {
                    const hasRouteKey = i % 2 === 0;
                    const options = hasRouteKey ? {
                        bind: { routeDependency: { index: i } },
                        validate: { query: { routeId: Joi.string().required() } },
                        cors: {
                            origin: [`https://route-${i}.example`],
                            maxAge: 120
                        }
                    } : {};

                    pluginServer.route({
                        method: 'GET',
                        path: `/platform/${i}`,
                        handler() {

                            return {
                                code: 0,
                                data: { index: i, bindKeys: Object.keys(this).sort() },
                                requestId: `request-${i}`,
                                unexpected: 'removed by response whitelist'
                            };
                        },
                        options
                    });
                }
            }
        });

        const routes = new Map(server.table()
            .filter((route) => route.path.startsWith('/platform/'))
            .map((route) => [Number(route.path.split('/').pop()), route]));

        expect(routes.size).to.equal(ROUTE_COUNT);

        for (let i = 0; i < ROUTE_COUNT; ++i) {
            const route = routes.get(i);
            const hasRouteKey = i % 2 === 0;
            const bindKeys = Object.keys(route.settings.bind).sort();
            const queryKeys = route.settings.validate.query.$_terms.keys.map((entry) => entry.key).sort();
            const expectedOrigin = hasRouteKey ? `https://route-${i}.example` : 'https://platform.example';
            const expectedMaxAge = hasRouteKey ? '120' : '600';

            expect(bindKeys).to.include(['userService', 'orderService', 'traceLogger']);
            expect(queryKeys).to.include(['page', 'pageSize', 'keyword']);

            if (hasRouteKey) {
                expect(bindKeys).to.include('routeDependency');
                expect(queryKeys).to.include('routeId');
                expect(bindKeys.length).to.equal(4);
                expect(queryKeys.length).to.equal(4);
            }
            else {
                expect(bindKeys.length).to.equal(3);
                expect(queryKeys.length).to.equal(3);
            }

            expect(route.settings.cors.origin).to.equal([expectedOrigin]);
            expect(route.settings.cors.maxAge).to.equal(Number(expectedMaxAge));

            const query = hasRouteKey ? `?routeId=route-${i}&page=2` : '?page=2';
            const actual = await server.inject({
                method: 'GET',
                url: `/platform/${i}${query}`,
                headers: { origin: expectedOrigin }
            });

            expect(actual.statusCode, `GET /platform/${i}`).to.equal(200);
            expect(actual.result.data.bindKeys).to.equal(bindKeys);
            expect(actual.result).to.equal({
                code: 0,
                data: { index: i, bindKeys },
                requestId: `request-${i}`
            });
            expect(actual.headers['access-control-allow-origin']).to.equal(expectedOrigin);
            expect(actual.headers['access-control-expose-headers']).to.equal('X-Request-Id,X-Trace-Id');

            const preflight = await server.inject({
                method: 'OPTIONS',
                url: `/platform/${i}`,
                headers: {
                    origin: expectedOrigin,
                    'access-control-request-method': 'GET',
                    'access-control-request-headers': 'X-Platform-Key'
                }
            });

            expect(preflight.statusCode, `OPTIONS /platform/${i}`).to.equal(200);
            expect(preflight.headers['access-control-allow-origin']).to.equal(expectedOrigin);
            expect(String(preflight.headers['access-control-max-age'])).to.equal(expectedMaxAge);
            expect(preflight.headers['access-control-allow-headers']).to.equal('Content-Type,X-Platform-Key');
            expect(preflight.headers['access-control-expose-headers']).to.equal('X-Request-Id,X-Trace-Id');
        }

        const invalid = await server.inject('/platform/1?page=not-a-number');
        expect(invalid.statusCode).to.equal(400);
        expect(invalid.result.validation.keys).to.equal(['page']);
        expect(invalid.result.message).to.contain('页码必须是数字');

        const queryValidation = routes.get(1).settings.validate.query.validate({ page: 'not-a-number' });
        expect(queryValidation.error.details[0].message).to.contain('页码必须是数字');
    });
});
