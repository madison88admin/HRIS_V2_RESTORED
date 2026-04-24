import React from 'react';
import Modal from './Modal';
import Button from './Button';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';

const ToneIcon = ({ tone }) => (
  tone === 'success' ? (
    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-green-600 shadow-sm ring-1 ring-green-100">
      <CheckCircle2 className="h-6 w-6" />
    </div>
  ) : tone === 'danger' ? (
    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-red-600 shadow-sm ring-1 ring-red-100">
      <XCircle className="h-6 w-6" />
    </div>
  ) : (
    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-warning-text shadow-sm ring-1 ring-amber-100">
      <AlertTriangle className="h-6 w-6" />
    </div>
  )
);

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  tone = 'warning',
  messageSecondary = '',
  confirmLeftIcon = null,
  confirmDisabled = false,
  children = null,
}) {
  const bannerClasses = tone === 'success'
    ? 'rounded-xl border border-green-200 bg-green-50 px-4 py-4 text-left'
    : tone === 'danger'
      ? 'rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-left'
    : 'rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-left';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={onClose} isDisabled={isLoading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            isLoading={isLoading}
            isDisabled={isLoading || confirmDisabled}
            leftIcon={confirmLeftIcon}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className={bannerClasses}>
        <div className="flex items-start gap-3">
          <ToneIcon tone={tone} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand-primary leading-5">
              {title}
            </p>
            {message ? (
              <p className="mt-2 text-sm text-gray-700 leading-6">
                {message}
              </p>
            ) : null}
            {messageSecondary ? (
              <p className="mt-1 text-xs leading-5 text-gray-500">
                {messageSecondary}
              </p>
            ) : null}
            {children ? (
              <div className="mt-4">
                {children}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  );
}
