import React from 'react';

const renderPolicyContent = (content) => {
  if (!content) return <p className="text-gray-500 italic">No content available.</p>;
  const lines = content.split('\n');
  const elements = [];
  let currentParagraph = [];

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
    } else if (trimmed === trimmed.toUpperCase() && trimmed.length > 3 && !trimmed.includes(' ')) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
      elements.push(
        <h3 key={`h-${index}`} className="text-[11px] font-semibold tracking-widest uppercase text-gray-400 mt-8 mb-3">
          {trimmed}
        </h3>
      );
    } else if (trimmed.endsWith(':') && trimmed.length < 50) {
      if (currentParagraph.length > 0) {
        elements.push(
          <p key={`p-${index}`} className="mb-4 leading-relaxed text-gray-800">
            {currentParagraph.join(' ')}
          </p>
        );
        currentParagraph = [];
      }
      elements.push(
        <h4 key={`h4-${index}`} className="text-base font-semibold text-gray-900 mt-4 mb-2">
          {trimmed}
        </h4>
      );
    } else {
      currentParagraph.push(trimmed);
    }
  });

  if (currentParagraph.length > 0) {
    elements.push(
      <p key="last" className="mb-4 leading-relaxed text-gray-800">
        {currentParagraph.join(' ')}
      </p>
    );
  }

  return elements;
};

const PolicyRenderer = ({ content }) => (
  <div className="prose prose-gray max-w-none">
    {renderPolicyContent(content)}
  </div>
);

export default PolicyRenderer;

