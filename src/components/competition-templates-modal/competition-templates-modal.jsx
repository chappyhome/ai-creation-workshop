/* eslint-disable react/jsx-no-literals, react/jsx-no-bind */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import Modal from '../../containers/modal.jsx';

import styles from './competition-templates-modal.css';

const CompetitionTemplatesModal = props => (
    <Modal
        className={styles.modalContent}
        contentLabel="比赛模板"
        id="competitionTemplatesModal"
        onRequestClose={props.onRequestClose}
    >
        <div className={styles.body}>
            <div className={styles.intro}>
                选择一个模板后会加载到当前 TurboWarp 编辑器。保存时会保存为你的个人作品，不会覆盖模板原件。
            </div>
            {props.error ? (
                <div className={styles.error}>
                    {props.error}
                </div>
            ) : null}
            <div className={styles.grid}>
                {props.templates.map(template => (
                    <article
                        className={styles.card}
                        key={template.id}
                    >
                        <div className={styles.cardHeader}>
                            <div className={styles.templateMark}>
                                AI
                            </div>
                            <div>
                                <h3 className={styles.title}>
                                    {template.title}
                                </h3>
                                <div className={styles.grade}>
                                    {template.grade}
                                </div>
                            </div>
                        </div>
                        <p className={styles.description}>
                            {template.description}
                        </p>
                        <div className={styles.abilityRow}>
                            {template.aiAbilities.map(ability => (
                                <span
                                    className={styles.ability}
                                    key={ability}
                                >
                                    {ability}
                                </span>
                            ))}
                        </div>
                        <button
                            className={classNames(styles.button, styles.primaryButton)}
                            disabled={props.loadingTemplateId === template.id}
                            type="button"
                            onClick={() => props.onOpenTemplate(template)}
                        >
                            {props.loadingTemplateId === template.id ? '正在打开...' : '打开模板'}
                        </button>
                    </article>
                ))}
            </div>
        </div>
    </Modal>
);

CompetitionTemplatesModal.propTypes = {
    error: PropTypes.string,
    loadingTemplateId: PropTypes.string,
    templates: PropTypes.arrayOf(PropTypes.shape({
        aiAbilities: PropTypes.arrayOf(PropTypes.string).isRequired,
        description: PropTypes.string.isRequired,
        grade: PropTypes.string.isRequired,
        id: PropTypes.string.isRequired,
        title: PropTypes.string.isRequired
    })).isRequired,
    onOpenTemplate: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired
};

export default CompetitionTemplatesModal;
