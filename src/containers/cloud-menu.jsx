/* eslint-disable react/jsx-no-literals, react/jsx-no-bind, no-alert */
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';
import VM from 'scratch-vm';
import {connect} from 'react-redux';

import LoginModal from '../components/login-modal/login-modal.jsx';
import MyProjectsModal from '../components/my-projects-modal/my-projects-modal.jsx';
import CompetitionSubmitModal from '../components/competition-submit-modal/competition-submit-modal.jsx';
import CompetitionTemplatesModal from '../components/competition-templates-modal/competition-templates-modal.jsx';
import Modal from './modal.jsx';
import dataURItoBlob from '../lib/data-uri-to-blob';
import {getMe, login, logout, register} from '../lib/cloud/auth';
import {
    createProject,
    deleteProject,
    downloadProject,
    forkProject,
    getDownloadUrl,
    listProjects,
    submitProject,
    updateProject,
    updateProjectMetadata,
    uploadThumbnail
} from '../lib/cloud/projects';
import {
    getCurrentCloudProject,
    setCurrentCloudProject,
    subscribeCurrentCloudProject
} from '../lib/cloud/current-project';
import {setProjectTitle} from '../reducers/project-title';
import {setProjectUnchanged} from '../reducers/project-changed';
import {setFileHandle, setProjectError} from '../reducers/tw';
import {openInvalidProjectModal, openLoadingProject, closeLoadingProject} from '../reducers/modals';
import {LoadingState, onLoadedProject, requestProjectUpload, getIsShowingProject} from '../reducers/project-state';
import {setFullScreen, setPlayer} from '../reducers/mode';
import {activateTab, BLOCKS_TAB_INDEX} from '../reducers/editor-tab';
import {registerCloudActions} from '../lib/cloud/action-bus';
import {
    ensureAIHelperExtensionURL,
    getAIHelperExtensionURL
} from '../lib/cloud/ai-helper-project';
import {
    competitionTemplates,
    loadCompetitionTemplate
} from '../lib/cloud/competition-templates';
import {setSearchParams} from '../lib/tw-navigation-utils';
import brandConfig from '../lib/cloud/brand-config';

import styles from '../components/cloud-menu/cloud-menu.css';

const CLOUD_SAVE_SLOT_ID = 'cloud-menu-save-slot';

const normalizeUser = response => {
    if (!response) return null;
    return response.user || response;
};

const normalizeProject = response => {
    if (!response) return null;
    return response.project || response;
};

const normalizeProjectList = response => {
    if (!response) return [];
    if (Array.isArray(response)) return response;
    return response.projects || [];
};

const normalizeTitle = title => (title || '未命名作品').trim() || '未命名作品';

class CloudMenu extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleAuthChange',
            'handleBindSaveTarget',
            'handleCloseLogin',
            'handleLoginSubmit',
            'handleCloseLogoutConfirm',
            'handleLogout',
            'handleOpenLogin',
            'handleOpenLogoutConfirm',
            'handleOpenRegister',
            'handleOpenProjects',
            'handleOpenTemplates',
            'handleCloseTemplates',
            'handleOpenTemplate',
            'handleRefreshProjects',
            'handleSave',
            'handleSaveAsCopy',
            'handleOpenProject',
            'handleRenameProject',
            'handleDeleteProject',
            'handleCopyProject',
            'handleDownloadProject',
            'handleProjectSearchChange',
            'handleSubmitCompetition',
            'handleOpenSubmit',
            'handleCloseSubmit',
            'clearExternalProjectParams',
            'hasUnsavedCloudChanges',
            'setNotice',
            'getProjectBlob',
            'getProjectThumbnail',
            'saveCloudProject'
        ]);
        this.state = {
            aiUsage: '',
            authBusy: false,
            authError: '',
            currentProject: getCurrentCloudProject(),
            description: '',
            loginMode: 'login',
            loginOpen: false,
            logoutBusy: false,
            logoutConfirmOpen: false,
            myProjectsError: '',
            myProjectsLoading: false,
            myProjectsOpen: false,
            password: '',
            projects: [],
            search: '',
            activityStatus: '',
            activityIsError: false,
            saveTarget: null,
            toastMessage: '',
            toastIsError: false,
            submitBusy: false,
            submitError: '',
            submitOpen: false,
            summary: '',
            templatesError: '',
            templatesOpen: false,
            templateLoadingId: '',
            title: '',
            user: null,
            username: ''
        };
    }
    componentDidMount () {
        this.unsubscribeProject = subscribeCurrentCloudProject(currentProject => {
            this.setState(previousState => ({
                activityIsError: currentProject.saved ? previousState.activityIsError : false,
                activityStatus: currentProject.saved ? previousState.activityStatus : '',
                currentProject
            }));
        });
        this.unregisterCloudActions = registerCloudActions({
            openLogin: this.handleOpenLogin,
            openProjects: this.handleOpenProjects,
            openTemplates: this.handleOpenTemplates,
            save: this.handleSave,
            saveAsCopy: this.handleSaveAsCopy
        });
        this.handleBindSaveTarget();
        getMe()
            .then(response => {
                this.setState({user: normalizeUser(response)});
            })
            .catch(() => {
                this.setState({user: null});
            });
    }
    componentDidUpdate (prevProps) {
        if (!this.state.saveTarget) {
            this.handleBindSaveTarget();
        }
        if (this.props.projectChanged && !prevProps.projectChanged) {
            if (this.state.currentProject.saved) {
                setCurrentCloudProject({saved: false});
            }
        }
    }
    componentWillUnmount () {
        if (this.unsubscribeProject) {
            this.unsubscribeProject();
        }
        if (this.unregisterCloudActions) {
            this.unregisterCloudActions();
        }
        if (this.toastTimer) {
            clearTimeout(this.toastTimer);
        }
    }
    handleBindSaveTarget () {
        if (typeof document === 'undefined') return;
        const saveTarget = document.getElementById(CLOUD_SAVE_SLOT_ID);
        if (saveTarget && saveTarget !== this.state.saveTarget) {
            this.setState({saveTarget});
        }
    }
    setNotice (message, isError, activityStatus) {
        if (this.toastTimer) {
            clearTimeout(this.toastTimer);
        }
        this.setState({
            activityIsError: Boolean(isError),
            activityStatus: typeof activityStatus === 'string' ? activityStatus : this.state.activityStatus,
            toastIsError: Boolean(isError),
            toastMessage: message
        });
        if (message) {
            this.toastTimer = setTimeout(() => {
                this.setState({
                    toastMessage: ''
                });
            }, isError ? 4200 : 2600);
        }
    }
    requireLogin () {
        if (this.state.user) return true;
        this.setState({
            authError: '',
            loginMode: 'login',
            loginOpen: true
        });
        this.setNotice('请先登录后再保存和管理作品。', true);
        return false;
    }
    handleAuthChange (field) {
        return e => {
            this.setState({
                [field]: e.target.value,
                authError: ''
            });
        };
    }
    handleOpenLogin () {
        this.setState({
            authError: '',
            loginMode: 'login',
            loginOpen: true
        });
    }
    handleOpenRegister () {
        this.setState({
            authError: '',
            loginMode: 'register',
            loginOpen: true
        });
    }
    handleCloseLogin () {
        this.setState({
            authError: '',
            loginOpen: false,
            password: ''
        });
    }
    handleOpenLogoutConfirm () {
        this.setState({
            logoutConfirmOpen: true
        });
    }
    handleCloseLogoutConfirm () {
        if (this.state.logoutBusy) return;
        this.setState({
            logoutConfirmOpen: false
        });
    }
    handleLoginSubmit () {
        const action = this.state.loginMode === 'register' ? register : login;
        this.setState({
            authBusy: true,
            authError: ''
        });
        action(this.state.username.trim(), this.state.password)
            .then(response => {
                this.setState({
                    authBusy: false,
                    loginOpen: false,
                    password: '',
                    user: normalizeUser(response)
                });
                this.setNotice('已登录，可以保存到我的作品了。', false, '');
            })
            .catch(error => {
                this.setState({
                    authBusy: false,
                    authError: error.message || '登录失败，请稍后再试。'
                });
            });
    }
    handleLogout () {
        this.setState({logoutBusy: true});
        logout()
            .then(() => {
                this.setState({
                    logoutBusy: false,
                    logoutConfirmOpen: false,
                    user: null
                });
                this.setNotice('已退出登录。', false, '');
            })
            .catch(error => {
                this.setState({logoutBusy: false});
                this.setNotice(error.message || '退出失败，请稍后再试。', true);
            });
    }
    async getProjectBlob () {
        const content = await this.props.vm.saveProjectSb3();
        if (content instanceof Blob) {
            return content;
        }
        return new Blob([content], {
            type: 'application/octet-stream'
        });
    }
    getProjectThumbnail () {
        return new Promise(resolve => {
            try {
                if (!this.props.vm.renderer || !this.props.vm.renderer.requestSnapshot) {
                    resolve(null);
                    return;
                }
                this.props.vm.postIOData('video', {forceTransparentPreview: true});
                this.props.vm.renderer.requestSnapshot(dataURI => {
                    this.props.vm.postIOData('video', {forceTransparentPreview: false});
                    resolve(dataURItoBlob(dataURI));
                });
                this.props.vm.renderer.draw();
            } catch (e) {
                resolve(null);
            }
        });
    }
    hasUnsavedCloudChanges () {
        const current = this.state.currentProject;
        const titleChanged = current.id &&
            normalizeTitle(this.props.projectTitle || current.title) !== normalizeTitle(current.title);
        const needsCopy = this.state.user && current.id && current.ownerId && current.ownerId !== this.state.user.id;
        return Boolean(
            !current.id ||
            !current.saved ||
            this.props.projectChanged ||
            titleChanged ||
            needsCopy
        );
    }
    async saveCloudProject (forceCopy) {
        if (!this.requireLogin()) return null;
        if (!this.props.canSaveProject) {
            this.setNotice('项目还没准备好，稍后再保存。', true);
            return null;
        }

        this.setNotice('正在保存到我的作品...', false, '保存中');
        const user = this.state.user;
        const current = getCurrentCloudProject();
        const title = this.props.projectTitle || current.title || '未命名作品';
        const shouldCreate = forceCopy || !current.id || current.ownerId !== user.id;
        const sourceType = shouldCreate ? (current.id ? 'fork' : 'editor') : (current.sourceType || 'editor');

        try {
            const blob = await this.getProjectBlob();
            const response = shouldCreate ?
                await createProject({
                    file: blob,
                    filename: `${title}.sb3`,
                    forkedFromProjectId: current.id,
                    sourceType,
                    title
                }) :
                await updateProject(current.id, {
                    file: blob,
                    filename: `${title}.sb3`,
                    sourceType,
                    title
                });
            const project = normalizeProject(response);
            const nextProject = setCurrentCloudProject({
                forkedFromProjectId: project.forked_from_project_id || current.forkedFromProjectId || null,
                id: project.id,
                ownerId: project.owner_id || user.id,
                saved: true,
                sourceType: project.source_type || sourceType,
                title: project.title || title
            });
            this.props.onSetProjectUnchanged();
            this.setState({currentProject: nextProject});

            const thumbnail = await this.getProjectThumbnail();
            if (thumbnail) {
                uploadThumbnail(project.id, thumbnail).catch(() => null);
            }

            this.setNotice(shouldCreate ? '已另存为新的作品。' : '已保存到我的作品。', false, '已保存');
            return project;
        } catch (error) {
            this.setNotice(error.message || '保存失败，请稍后再试。', true, '未保存');
            return null;
        }
    }
    handleSave () {
        if (!this.hasUnsavedCloudChanges()) {
            this.setNotice('当前作品已经保存。', false, '已保存');
            return null;
        }
        return this.saveCloudProject(false);
    }
    handleSaveAsCopy () {
        return this.saveCloudProject(true);
    }
    handleProjectSearchChange (e) {
        this.setState({search: e.target.value});
    }
    handleOpenProjects () {
        if (!this.requireLogin()) return;
        this.setState({
            myProjectsOpen: true,
            myProjectsError: ''
        });
        this.handleRefreshProjects();
    }
    handleOpenTemplates () {
        this.setState({
            templatesError: '',
            templatesOpen: true
        });
    }
    handleCloseTemplates () {
        if (this.state.templateLoadingId) return;
        this.setState({
            templatesError: '',
            templatesOpen: false
        });
    }
    async handleOpenTemplate (template) {
        this.setState({
            templateLoadingId: template.id,
            templatesError: ''
        });
        this.setNotice('正在打开比赛模板...', false, '');
        this.clearExternalProjectParams();
        this.props.onEnterEditorMode();
        this.props.onActivateBlocksTab();
        this.props.onStartLoadingProject();
        this.props.onRequestProjectUpload(this.props.loadingState);
        try {
            const data = await ensureAIHelperExtensionURL(await loadCompetitionTemplate(template));
            this.props.vm.clear();
            this.props.vm.quit();
            await this.props.vm.loadProject(data);
            await this.props.vm.extensionManager.loadExtensionURL(getAIHelperExtensionURL())
                .catch(() => null);
            this.props.vm.renderer.draw();
            this.props.onSetProjectTitle(template.title);
            this.props.onSetFileHandle(null);
            this.props.onFinishLoadingProject(true);
            this.props.onCloseLoadingProject();
            this.props.onSetProjectUnchanged();
            setCurrentCloudProject({
                forkedFromProjectId: null,
                id: null,
                ownerId: null,
                saved: false,
                sourceType: 'template',
                title: template.title
            });
            this.setState({
                templateLoadingId: '',
                templatesOpen: false
            });
            this.setNotice('已打开比赛模板，可保存为你的作品。', false, '未保存');
        } catch (error) {
            this.props.onFinishLoadingProject(false);
            this.props.onCloseLoadingProject();
            this.props.onLoadingFailed(error);
            this.setState({
                templateLoadingId: '',
                templatesError: error.message || '模板打开失败。'
            });
            this.setNotice(error.message || '模板打开失败。', true, '');
        }
    }
    handleRefreshProjects () {
        if (!this.state.user) return;
        this.setState({
            myProjectsLoading: true,
            myProjectsError: ''
        });
        listProjects()
            .then(response => {
                this.setState({
                    myProjectsLoading: false,
                    projects: normalizeProjectList(response)
                });
            })
            .catch(error => {
                this.setState({
                    myProjectsError: error.message || '作品列表加载失败。',
                    myProjectsLoading: false
                });
            });
    }
    clearExternalProjectParams () {
        const searchParams = new URLSearchParams(location.search);
        let changed = false;
        ['project_url', 'token'].forEach(key => {
            if (searchParams.has(key)) {
                searchParams.delete(key);
                changed = true;
            }
        });
        if (changed) {
            setSearchParams(searchParams);
        }
    }
    async handleOpenProject (project) {
        if (this.props.projectChanged) {
            const ok = confirm('当前作品有未保存修改，确定要打开我的作品吗？');
            if (!ok) return;
        }

        this.setNotice('正在打开我的作品...', false, '');
        this.clearExternalProjectParams();
        this.props.onEnterEditorMode();
        this.props.onActivateBlocksTab();
        this.props.onStartLoadingProject();
        this.props.onRequestProjectUpload(this.props.loadingState);
        try {
            const data = await ensureAIHelperExtensionURL(await downloadProject(project.id));
            this.props.vm.clear();
            this.props.vm.quit();
            await this.props.vm.loadProject(data);
            this.props.vm.renderer.draw();
            this.props.onSetProjectTitle(project.title || '未命名作品');
            this.props.onSetFileHandle(null);
            this.props.onFinishLoadingProject(true);
            this.props.onCloseLoadingProject();
            this.props.onSetProjectUnchanged();
            setCurrentCloudProject({
                forkedFromProjectId: project.forked_from_project_id || null,
                id: project.id,
                ownerId: project.owner_id,
                saved: true,
                sourceType: project.source_type || 'cloud',
                title: project.title || '未命名作品'
            });
            this.setState({myProjectsOpen: false});
            this.setNotice('已打开作品。', false, '已保存');
        } catch (error) {
            this.props.onFinishLoadingProject(false);
            this.props.onCloseLoadingProject();
            this.props.onLoadingFailed(error);
            this.setNotice(error.message || '作品打开失败。', true, '');
        }
    }
    handleRenameProject (project, title) {
        const nextTitle = normalizeTitle(title);
        return updateProjectMetadata(project.id, {title: nextTitle})
            .then(() => {
                const current = getCurrentCloudProject();
                if (current.id === project.id) {
                    setCurrentCloudProject({title: nextTitle});
                    this.props.onSetProjectTitle(nextTitle);
                }
                this.handleRefreshProjects();
            });
    }
    handleDeleteProject (project) {
        const ok = confirm(`确定删除“${project.title || '未命名作品'}”吗？`);
        if (!ok) return;
        deleteProject(project.id)
            .then(() => this.handleRefreshProjects())
            .catch(error => {
                this.setState({myProjectsError: error.message || '删除失败。'});
            });
    }
    handleCopyProject (project) {
        forkProject(project.id)
            .then(() => this.handleRefreshProjects())
            .catch(error => {
                this.setState({myProjectsError: error.message || '复制失败。'});
            });
    }
    handleDownloadProject (project) {
        window.open(getDownloadUrl(project.id), '_blank', 'noopener,noreferrer');
    }
    handleOpenSubmit () {
        if (!this.requireLogin()) return;
        const current = getCurrentCloudProject();
        if (!current.id || !current.saved) {
            this.setState({
                submitError: '请先保存到我的作品，再提交。',
                submitOpen: true,
                title: this.props.projectTitle || current.title || '未命名作品'
            });
            return;
        }
        this.setState({
            aiUsage: '',
            description: '',
            submitError: '',
            submitOpen: true,
            summary: '',
            title: this.props.projectTitle || current.title || '未命名作品'
        });
    }
    handleCloseSubmit () {
        this.setState({
            submitError: '',
            submitOpen: false
        });
    }
    handleSubmitCompetition () {
        const current = getCurrentCloudProject();
        if (!current.id || !current.saved) {
            this.setState({submitError: '请先保存到我的作品，再提交。'});
            return;
        }
        this.setState({
            submitBusy: true,
            submitError: ''
        });
        submitProject(current.id, {
            ai_usage: this.state.aiUsage,
            description: this.state.description,
            summary: this.state.summary,
            title: this.state.title || this.props.projectTitle || '未命名作品'
        })
            .then(() => {
                this.setState({
                    submitBusy: false,
                    submitOpen: false
                });
                this.setNotice('已提交。', false);
            })
            .catch(error => {
                this.setState({
                    submitBusy: false,
                    submitError: error.message || '提交失败，请稍后再试。'
                });
            });
    }
    renderSaveControls (status, statusIsError, hasUnsavedChanges, saveButtonDisabled) {
        const statusClassName = statusIsError ?
            [styles.status, styles.saveSlotStatus, styles.statusError, styles.saveSlotStatusError].join(' ') :
            [styles.status, styles.saveSlotStatus].join(' ');
        const saveButtonClassName = !saveButtonDisabled && hasUnsavedChanges ?
            [styles.saveButton, styles.saveSlotButton, styles.saveButtonReady, styles.saveSlotButtonReady].join(' ') :
            [styles.saveButton, styles.saveSlotButton].join(' ');

        return (
            <div className={styles.saveControls}>
                {status ? (
                    <span className={statusClassName}>
                        {status}
                    </span>
                ) : null}
                <button
                    className={saveButtonClassName}
                    disabled={saveButtonDisabled}
                    title={hasUnsavedChanges ? '保存当前作品到我的作品' : '当前没有新的修改'}
                    type="button"
                    onClick={this.handleSave}
                >
                    保存
                </button>
            </div>
        );
    }
    renderAccountControls () {
        return (
            <div className={styles.accountControls}>
                <button
                    className={[styles.button, styles.primaryButton].join(' ')}
                    type="button"
                    onClick={this.handleOpenProjects}
                >
                    我的作品
                </button>
                {this.state.user ? (
                    <React.Fragment>
                        <span
                            className={styles.userName}
                            title={this.state.user.username}
                        >
                            {this.state.user.username}
                        </span>
                        <button
                            className={styles.logoutButton}
                            type="button"
                            onClick={this.handleOpenLogoutConfirm}
                        >
                            退出
                        </button>
                    </React.Fragment>
                ) : (
                    <button
                        className={styles.button}
                        type="button"
                        onClick={this.handleOpenLogin}
                    >
                        登录
                    </button>
                )}
            </div>
        );
    }
    render () {
        const hasUnsavedChanges = this.hasUnsavedCloudChanges();
        const activityStatus = hasUnsavedChanges && this.state.activityStatus !== '保存中' ?
            '' :
            this.state.activityStatus;
        const status = activityStatus || (hasUnsavedChanges ? '未保存' : '已保存');
        const statusIsError = activityStatus ? this.state.activityIsError : false;
        const saveInProgress = status === '保存中';
        const saveButtonDisabled = !this.props.canSaveProject || saveInProgress || !hasUnsavedChanges;
        const saveControls = this.renderSaveControls(
            status,
            statusIsError,
            hasUnsavedChanges,
            saveButtonDisabled
        );

        return (
            <React.Fragment>
                {this.state.saveTarget ?
                    ReactDOM.createPortal(saveControls, this.state.saveTarget) :
                    null}
                {this.state.toastMessage ? (
                    <div
                        className={this.state.toastIsError ?
                            [styles.cloudToast, styles.cloudToastError].join(' ') :
                            styles.cloudToast}
                    >
                        {this.state.toastMessage}
                    </div>
                ) : null}
                <div className={styles.cloudMenu}>
                    {this.state.saveTarget ? null : saveControls}
                    {this.renderAccountControls()}
                </div>
                {this.state.logoutConfirmOpen ? (
                    <Modal
                        className={styles.confirmModalContent}
                        contentLabel="退出登录"
                        id="cloudLogoutConfirmModal"
                        onRequestClose={this.handleCloseLogoutConfirm}
                    >
                        <div className={styles.confirmBody}>
                            <div className={styles.confirmTitle}>
                                退出登录
                            </div>
                            <div className={styles.confirmMessage}>
                                确定退出当前账号吗？未保存的作品请先点击保存。
                            </div>
                            <div className={styles.confirmActions}>
                                <button
                                    className={styles.confirmButton}
                                    disabled={this.state.logoutBusy}
                                    type="button"
                                    onClick={this.handleCloseLogoutConfirm}
                                >
                                    取消
                                </button>
                                <button
                                    className={[styles.confirmButton, styles.confirmPrimaryButton].join(' ')}
                                    disabled={this.state.logoutBusy}
                                    type="button"
                                    onClick={this.handleLogout}
                                >
                                    {this.state.logoutBusy ? '正在退出...' : '确认退出'}
                                </button>
                            </div>
                        </div>
                    </Modal>
                ) : null}
                {this.state.loginOpen ? (
                    <LoginModal
                        busy={this.state.authBusy}
                        error={this.state.authError}
                        mode={this.state.loginMode}
                        password={this.state.password}
                        username={this.state.username}
                        onChangePassword={this.handleAuthChange('password')}
                        onChangeUsername={this.handleAuthChange('username')}
                        onRequestClose={this.handleCloseLogin}
                        onSubmit={this.handleLoginSubmit}
                        onSwitchLogin={this.handleOpenLogin}
                        onSwitchRegister={this.handleOpenRegister}
                    />
                ) : null}
                {this.state.myProjectsOpen ? (
                    <MyProjectsModal
                        error={this.state.myProjectsError}
                        loading={this.state.myProjectsLoading}
                        projects={this.state.projects}
                        search={this.state.search}
                        onCopy={this.handleCopyProject}
                        onDelete={this.handleDeleteProject}
                        onDownload={this.handleDownloadProject}
                        onOpen={this.handleOpenProject}
                        onRefresh={this.handleRefreshProjects}
                        onRename={this.handleRenameProject}
                        onRequestClose={() => this.setState({myProjectsOpen: false})}
                        onSearchChange={this.handleProjectSearchChange}
                    />
                ) : null}
                {this.state.templatesOpen ? (
                    <CompetitionTemplatesModal
                        error={this.state.templatesError}
                        loadingTemplateId={this.state.templateLoadingId}
                        templates={competitionTemplates}
                        onOpenTemplate={this.handleOpenTemplate}
                        onRequestClose={this.handleCloseTemplates}
                    />
                ) : null}
                {brandConfig.features.competitionSubmission && this.state.submitOpen ? (
                    <CompetitionSubmitModal
                        aiUsage={this.state.aiUsage}
                        busy={this.state.submitBusy}
                        description={this.state.description}
                        error={this.state.submitError}
                        summary={this.state.summary}
                        title={this.state.title || ''}
                        onChangeAiUsage={e => this.setState({aiUsage: e.target.value})}
                        onChangeDescription={e => this.setState({description: e.target.value})}
                        onChangeSummary={e => this.setState({summary: e.target.value})}
                        onChangeTitle={e => this.setState({title: e.target.value})}
                        onRequestClose={this.handleCloseSubmit}
                        onSubmit={this.handleSubmitCompetition}
                    />
                ) : null}
            </React.Fragment>
        );
    }
}

CloudMenu.propTypes = {
    canSaveProject: PropTypes.bool,
    loadingState: PropTypes.oneOf(Object.keys(LoadingState)),
    onActivateBlocksTab: PropTypes.func.isRequired,
    onCloseLoadingProject: PropTypes.func.isRequired,
    onEnterEditorMode: PropTypes.func.isRequired,
    onFinishLoadingProject: PropTypes.func.isRequired,
    onLoadingFailed: PropTypes.func.isRequired,
    onRequestProjectUpload: PropTypes.func.isRequired,
    onSetFileHandle: PropTypes.func.isRequired,
    onSetProjectTitle: PropTypes.func.isRequired,
    onSetProjectUnchanged: PropTypes.func.isRequired,
    onStartLoadingProject: PropTypes.func.isRequired,
    projectChanged: PropTypes.bool,
    projectTitle: PropTypes.string,
    vm: PropTypes.instanceOf(VM).isRequired
};

const mapStateToProps = state => {
    const loadingState = state.scratchGui.projectState.loadingState;
    return {
        canSaveProject: getIsShowingProject(loadingState),
        loadingState,
        projectChanged: state.scratchGui.projectChanged,
        projectTitle: state.scratchGui.projectTitle,
        vm: state.scratchGui.vm
    };
};

const mapDispatchToProps = dispatch => ({
    onActivateBlocksTab: () => dispatch(activateTab(BLOCKS_TAB_INDEX)),
    onCloseLoadingProject: () => dispatch(closeLoadingProject()),
    onEnterEditorMode: () => {
        dispatch(setFullScreen(false));
        dispatch(setPlayer(false));
    },
    onFinishLoadingProject: success => {
        const action = onLoadedProject(LoadingState.LOADING_VM_FILE_UPLOAD, false, success);
        if (action) dispatch(action);
    },
    onLoadingFailed: error => {
        dispatch(setProjectError(error));
        dispatch(openInvalidProjectModal());
    },
    onRequestProjectUpload: loadingState => {
        const action = requestProjectUpload(loadingState);
        if (action) dispatch(action);
    },
    onSetFileHandle: fileHandle => dispatch(setFileHandle(fileHandle)),
    onSetProjectTitle: title => dispatch(setProjectTitle(title)),
    onSetProjectUnchanged: () => dispatch(setProjectUnchanged()),
    onStartLoadingProject: () => dispatch(openLoadingProject())
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(CloudMenu);
