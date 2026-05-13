const defaultState = {
    id: null,
    ownerId: null,
    sourceType: 'local',
    forkedFromProjectId: null,
    saved: false,
    title: ''
};

let currentProject = {...defaultState};

const listeners = new Set();

const notify = () => {
    for (const listener of listeners) {
        listener(currentProject);
    }
};

const getCurrentCloudProject = () => currentProject;

const setCurrentCloudProject = nextState => {
    currentProject = {
        ...currentProject,
        ...nextState
    };
    notify();
    return currentProject;
};

const clearCurrentCloudProject = sourceType => setCurrentCloudProject({
    ...defaultState,
    sourceType: sourceType || 'local'
});

const subscribeCurrentCloudProject = listener => {
    listeners.add(listener);
    listener(currentProject);
    return () => listeners.delete(listener);
};

export {
    clearCurrentCloudProject,
    getCurrentCloudProject,
    setCurrentCloudProject,
    subscribeCurrentCloudProject
};
