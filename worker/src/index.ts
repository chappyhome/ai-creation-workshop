import {route} from './router';
import {Env} from './security';

export default {
    fetch (request: Request, env: Env) {
        return route(request, env);
    }
};
