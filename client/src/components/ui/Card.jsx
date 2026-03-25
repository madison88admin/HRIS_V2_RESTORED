import React from 'react';

export default function Card({ children, onClick, className = '' }) {
  return (
    <div
      className={`bg-white border border-gray-200 rounded-lg shadow-sm p-4 ${onClick ? 'cursor-pointer hover:shadow-md' : ''} ${className}`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
