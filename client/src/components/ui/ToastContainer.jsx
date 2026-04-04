import React from 'react';
import Toast from './Toast';

export default function ToastContainer({ toasts, onClose }) {
  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 items-end">
      {toasts.map(t => (
        <Toast key={t.id} {...t} standalone={false} onClose={() => onClose(t.id)} />
      ))}
    </div>
  );
}
