/* eslint-disable react/jsx-no-literals, react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import Modal from '../../containers/modal.jsx';

import styles from './my-projects-modal.css';

const PAGE_SIZE = 8;

const formatDate = value => {
    if (!value) return '未知时间';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '未知时间';
    return date.toLocaleString();
};

const MyProjectsModal = props => {
    const [page, setPage] = React.useState(1);
    const [renameBusy, setRenameBusy] = React.useState(false);
    const [renameError, setRenameError] = React.useState('');
    const [renameProject, setRenameProject] = React.useState(null);
    const [renameValue, setRenameValue] = React.useState('');
    const [deleteBusy, setDeleteBusy] = React.useState(false);
    const [deleteError, setDeleteError] = React.useState('');
    const [deleteProject, setDeleteProject] = React.useState(null);
    const projects = props.projects
        .filter(project => (project.title || '未命名作品').toLowerCase().includes(props.search.toLowerCase()))
        .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
    const pageCount = Math.max(1, Math.ceil(projects.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pageStart = (currentPage - 1) * PAGE_SIZE;
    const visibleProjects = projects.slice(pageStart, pageStart + PAGE_SIZE);

    React.useEffect(() => {
        setPage(1);
    }, [props.projects.length, props.search]);

    const openRename = project => {
        setRenameProject(project);
        setRenameValue(project.title || '未命名作品');
        setRenameError('');
    };
    const closeRename = () => {
        if (renameBusy) return;
        setRenameProject(null);
        setRenameValue('');
        setRenameError('');
    };
    const submitRename = () => {
        const title = renameValue.trim();
        if (!title) {
            setRenameError('作品名称不能为空。');
            return;
        }
        setRenameBusy(true);
        setRenameError('');
        Promise.resolve(props.onRename(renameProject, title))
            .then(() => {
                setRenameBusy(false);
                setRenameProject(null);
                setRenameValue('');
            })
            .catch(error => {
                setRenameBusy(false);
                setRenameError(error.message || '修改失败，请稍后再试。');
            });
    };
    const handleRenameKeyDown = event => {
        if (event.key === 'Enter') {
            submitRename();
        } else if (event.key === 'Escape') {
            closeRename();
        }
    };
    const openDelete = project => {
        setDeleteProject(project);
        setDeleteError('');
    };
    const closeDelete = () => {
        if (deleteBusy) return;
        setDeleteProject(null);
        setDeleteError('');
    };
    const submitDelete = () => {
        setDeleteBusy(true);
        setDeleteError('');
        Promise.resolve(props.onDelete(deleteProject))
            .then(() => {
                setDeleteBusy(false);
                setDeleteProject(null);
            })
            .catch(error => {
                setDeleteBusy(false);
                setDeleteError(error.message || '删除失败，请稍后再试。');
            });
    };

    return (
        <Modal
            className={styles.modalContent}
            contentLabel="我的作品"
            id="myProjectsModal"
            onRequestClose={props.onRequestClose}
        >
            <div className={styles.body}>
                <div className={styles.toolbar}>
                    <input
                        className={styles.search}
                        placeholder="搜索作品"
                        value={props.search}
                        onChange={props.onSearchChange}
                    />
                    <button
                        className={styles.button}
                        disabled={props.loading}
                        type="button"
                        onClick={props.onRefresh}
                    >
                        刷新
                    </button>
                </div>
                {props.error ? (
                    <div className={styles.error}>
                        {props.error}
                    </div>
                ) : null}
                {props.loading ? (
                    <div className={styles.status}>
                        正在加载作品...
                    </div>
                ) : projects.length === 0 ? (
                    <div className={styles.status}>
                        还没有云端作品。保存当前作品后会显示在这里。
                    </div>
                ) : (
                    <React.Fragment>
                        <div className={styles.grid}>
                            {visibleProjects.map(project => (
                                <article
                                    className={styles.card}
                                    key={project.id}
                                >
                                    <button
                                        className={styles.thumbnailButton}
                                        type="button"
                                        onClick={() => props.onOpen(project)}
                                    >
                                        {project.thumbnail_url ? (
                                            <React.Fragment>
                                                <img
                                                    alt=""
                                                    src={project.thumbnail_url}
                                                    draggable={false}
                                                    onError={event => {
                                                        event.currentTarget.style.display = 'none';
                                                        event.currentTarget.nextSibling.style.display = 'flex';
                                                    }}
                                                />
                                                <span
                                                    className={classNames(
                                                        styles.thumbnailPlaceholder,
                                                        styles.thumbnailFallback
                                                    )}
                                                >
                                                    作品截图
                                                </span>
                                            </React.Fragment>
                                        ) : (
                                            <span className={styles.thumbnailPlaceholder}>
                                                作品截图
                                            </span>
                                        )}
                                    </button>
                                    <div className={styles.cardBody}>
                                        <div
                                            className={styles.title}
                                            title={project.title || '未命名作品'}
                                        >
                                            {project.title || '未命名作品'}
                                        </div>
                                        <div className={styles.meta}>
                                            {formatDate(project.updated_at || project.created_at)}
                                        </div>
                                        <div className={styles.secondaryActions}>
                                            <button
                                                className={classNames(styles.button, styles.primaryButton)}
                                                type="button"
                                                onClick={() => props.onOpen(project)}
                                            >
                                                打开
                                            </button>
                                            <button
                                                className={styles.button}
                                                type="button"
                                                onClick={() => openRename(project)}
                                            >
                                                改名
                                            </button>
                                            <button
                                                className={styles.button}
                                                type="button"
                                                onClick={() => props.onCopy(project)}
                                            >
                                                复制
                                            </button>
                                            <button
                                                className={styles.button}
                                                type="button"
                                                onClick={() => props.onDownload(project)}
                                            >
                                                下载
                                            </button>
                                            <button
                                                className={classNames(styles.button, styles.dangerButton)}
                                                type="button"
                                                onClick={() => openDelete(project)}
                                            >
                                                删除
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                        <div className={styles.pagination}>
                            <span>
                                共 {projects.length} 个作品，第 {currentPage} / {pageCount} 页
                            </span>
                            <div className={styles.pageButtons}>
                                <button
                                    className={styles.button}
                                    disabled={currentPage <= 1}
                                    type="button"
                                    onClick={() => setPage(currentPage - 1)}
                                >
                                    上一页
                                </button>
                                <button
                                    className={styles.button}
                                    disabled={currentPage >= pageCount}
                                    type="button"
                                    onClick={() => setPage(currentPage + 1)}
                                >
                                    下一页
                                </button>
                            </div>
                        </div>
                    </React.Fragment>
                )}
                {renameProject ? (
                    <div className={styles.renameOverlay}>
                        <div className={styles.renamePanel}>
                            <div className={styles.renameHeader}>
                                <div>
                                    <div className={styles.renameTitle}>
                                        修改作品名称
                                    </div>
                                    <div className={styles.renameHint}>
                                        新名称会同步到我的作品列表。
                                    </div>
                                </div>
                                <button
                                    aria-label="关闭"
                                    className={styles.renameClose}
                                    disabled={renameBusy}
                                    type="button"
                                    onClick={closeRename}
                                >
                                    ×
                                </button>
                            </div>
                            <input
                                autoFocus
                                className={styles.renameInput}
                                disabled={renameBusy}
                                maxLength="100"
                                placeholder="输入作品名称"
                                value={renameValue}
                                onChange={event => {
                                    setRenameValue(event.target.value);
                                    setRenameError('');
                                }}
                                onKeyDown={handleRenameKeyDown}
                            />
                            {renameError ? (
                                <div className={styles.renameError}>
                                    {renameError}
                                </div>
                            ) : null}
                            <div className={styles.renameActions}>
                                <button
                                    className={styles.renameCancel}
                                    disabled={renameBusy}
                                    type="button"
                                    onClick={closeRename}
                                >
                                    取消
                                </button>
                                <button
                                    className={styles.renameSubmit}
                                    disabled={renameBusy}
                                    type="button"
                                    onClick={submitRename}
                                >
                                    {renameBusy ? '保存中...' : '保存'}
                                </button>
                            </div>
                        </div>
                    </div>
                ) : null}
                {deleteProject ? (
                    <div className={styles.confirmOverlay}>
                        <div className={styles.confirmPanel}>
                            <div className={styles.confirmIcon}>
                                !
                            </div>
                            <div className={styles.confirmTitle}>
                                删除这个作品？
                            </div>
                            <div className={styles.confirmText}>
                                “{deleteProject.title || '未命名作品'}”会从我的作品中移除，这个操作不能撤销。
                            </div>
                            {deleteError ? (
                                <div className={styles.renameError}>
                                    {deleteError}
                                </div>
                            ) : null}
                            <div className={styles.confirmActions}>
                                <button
                                    className={styles.confirmCancel}
                                    disabled={deleteBusy}
                                    type="button"
                                    onClick={closeDelete}
                                >
                                    取消
                                </button>
                                <button
                                    className={styles.confirmDelete}
                                    disabled={deleteBusy}
                                    type="button"
                                    onClick={submitDelete}
                                >
                                    {deleteBusy ? '删除中...' : '确认删除'}
                                </button>
                            </div>
                        </div>
                    </div>
                ) : null}
            </div>
        </Modal>
    );
};

MyProjectsModal.propTypes = {
    error: PropTypes.string,
    loading: PropTypes.bool,
    projects: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        thumbnail_url: PropTypes.string,
        title: PropTypes.string,
        updated_at: PropTypes.string
    })).isRequired,
    search: PropTypes.string.isRequired,
    onCopy: PropTypes.func.isRequired,
    onDelete: PropTypes.func.isRequired,
    onDownload: PropTypes.func.isRequired,
    onOpen: PropTypes.func.isRequired,
    onRefresh: PropTypes.func.isRequired,
    onRename: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onSearchChange: PropTypes.func.isRequired
};

export default MyProjectsModal;
