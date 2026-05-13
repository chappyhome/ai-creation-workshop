let handlers = {};

const registerCloudActions = nextHandlers => {
    handlers = nextHandlers || {};
    return () => {
        if (handlers === nextHandlers) {
            handlers = {};
        }
    };
};

const dispatchCloudAction = (action, payload) => {
    const handler = handlers[action];
    if (handler) {
        handler(payload);
    }
};

export {
    dispatchCloudAction,
    registerCloudActions
};
