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
                                                onClick={() => props.onRename(project)}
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
                                                onClick={() => props.onDelete(project)}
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
