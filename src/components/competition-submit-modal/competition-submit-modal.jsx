/* eslint-disable react/jsx-no-literals */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import Modal from '../../containers/modal.jsx';

import styles from './competition-submit-modal.css';

const CompetitionSubmitModal = props => (
    <Modal
        className={styles.modalContent}
        contentLabel="提交比赛"
        id="competitionSubmitModal"
        onRequestClose={props.onRequestClose}
    >
        <div className={styles.body}>
            <div className={styles.hint}>
                提交会使用当前云端作品的最新版本。提交前请先保存到云端。
            </div>
            <label className={styles.field}>
                作品标题
                <input
                    maxLength={100}
                    value={props.title}
                    onChange={props.onChangeTitle}
                />
            </label>
            <label className={styles.field}>
                一句话介绍
                <textarea
                    maxLength={200}
                    value={props.summary}
                    onChange={props.onChangeSummary}
                />
            </label>
            <label className={styles.field}>
                创意说明
                <textarea
                    maxLength={1000}
                    value={props.description}
                    onChange={props.onChangeDescription}
                />
            </label>
            <label className={styles.field}>
                使用了哪些 AI 能力
                <textarea
                    maxLength={500}
                    value={props.aiUsage}
                    onChange={props.onChangeAiUsage}
                />
            </label>
            {props.error ? (
                <div className={styles.error}>
                    {props.error}
                </div>
            ) : null}
            <div className={styles.buttonRow}>
                <button
                    className={styles.button}
                    type="button"
                    onClick={props.onRequestClose}
                >
                    取消
                </button>
                <button
                    className={classNames(styles.button, styles.primaryButton)}
                    disabled={props.busy}
                    type="button"
                    onClick={props.onSubmit}
                >
                    {props.busy ? '正在提交...' : '确认提交'}
                </button>
            </div>
        </div>
    </Modal>
);

CompetitionSubmitModal.propTypes = {
    aiUsage: PropTypes.string.isRequired,
    busy: PropTypes.bool,
    description: PropTypes.string.isRequired,
    error: PropTypes.string,
    summary: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    onChangeAiUsage: PropTypes.func.isRequired,
    onChangeDescription: PropTypes.func.isRequired,
    onChangeSummary: PropTypes.func.isRequired,
    onChangeTitle: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onSubmit: PropTypes.func.isRequired
};

export default CompetitionSubmitModal;
