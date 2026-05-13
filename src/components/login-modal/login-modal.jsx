/* eslint-disable react/jsx-no-literals */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';

import Modal from '../../containers/modal.jsx';

import styles from './login-modal.css';

const LoginModal = props => (
    <Modal
        className={styles.modalContent}
        contentLabel={props.mode === 'register' ? '注册账号' : '登录'}
        id="cloudLoginModal"
        onRequestClose={props.onRequestClose}
    >
        <div className={styles.body}>
            <div className={styles.tabs}>
                <button
                    className={classNames(styles.tab, {
                        [styles.tabActive]: props.mode === 'login'
                    })}
                    type="button"
                    onClick={props.onSwitchLogin}
                >
                    登录
                </button>
                <button
                    className={classNames(styles.tab, {
                        [styles.tabActive]: props.mode === 'register'
                    })}
                    type="button"
                    onClick={props.onSwitchRegister}
                >
                    注册
                </button>
            </div>
            <label className={styles.field}>
                用户名
                <input
                    autoFocus
                    maxLength={20}
                    name="username"
                    value={props.username}
                    onChange={props.onChangeUsername}
                />
            </label>
            <label className={styles.field}>
                密码
                <input
                    minLength={6}
                    name="password"
                    type="password"
                    value={props.password}
                    onChange={props.onChangePassword}
                />
            </label>
            <div className={styles.hint}>
                用户名支持中文、英文、数字、下划线和短横线，长度 3-20 位。密码至少 6 位。
            </div>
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
                    {props.busy ? '请稍候...' : (props.mode === 'register' ? '注册并登录' : '登录')}
                </button>
            </div>
        </div>
    </Modal>
);

LoginModal.propTypes = {
    busy: PropTypes.bool,
    error: PropTypes.string,
    mode: PropTypes.oneOf(['login', 'register']).isRequired,
    password: PropTypes.string.isRequired,
    username: PropTypes.string.isRequired,
    onChangePassword: PropTypes.func.isRequired,
    onChangeUsername: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onSubmit: PropTypes.func.isRequired,
    onSwitchLogin: PropTypes.func.isRequired,
    onSwitchRegister: PropTypes.func.isRequired
};

export default LoginModal;
