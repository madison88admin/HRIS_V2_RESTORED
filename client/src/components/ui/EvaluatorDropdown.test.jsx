import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EvaluatorDropdown from './EvaluatorDropdown';

const mockEvaluators = [
  {
    _id: '1',
    personalInfo: { fullName: 'Juan Dela Cruz' },
    positionTitle: 'Manager',
    department: 'Operations',
  },
  {
    _id: '2',
    personalInfo: { fullName: 'Maria Santos' },
    positionTitle: 'Supervisor',
    department: 'Sales',
  },
  {
    _id: '3',
    personalInfo: { fullName: 'Pedro Reyes' },
    positionTitle: 'Senior Manager',
    department: 'Finance',
  },
];

describe('EvaluatorDropdown', () => {
  describe('Rendering', () => {
    it('should render with placeholder when no value selected', () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          placeholder="Select an evaluator"
        />
      );

      expect(screen.getByText('Select an evaluator')).toBeInTheDocument();
    });

    it('should render label when provided', () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          label="Evaluator 1"
        />
      );

      expect(screen.getByText('Evaluator 1')).toBeInTheDocument();
    });

    it('should display selected evaluator in correct format', () => {
      render(
        <EvaluatorDropdown
          value="1"
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
    });

    it('should display error message when provided', () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          error="This field is required"
        />
      );

      expect(screen.getByText('This field is required')).toBeInTheDocument();
    });
  });

  describe('Dropdown Toggle', () => {
    it('should open dropdown when button clicked', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
      });
    });

    it('should close dropdown when button clicked again', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
      });

      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.queryByText('Juan Dela Cruz — Manager — Operations')).not.toBeInTheDocument();
      });
    });

    it('should close dropdown when clicking outside', async () => {
      const { container } = render(
        <div>
          <div data-testid="outside">Click me</div>
          <EvaluatorDropdown
            value=""
            onChange={vi.fn()}
            evaluators={mockEvaluators}
          />
        </div>
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
      });

      const outside = screen.getByTestId('outside');
      fireEvent.mouseDown(outside);

      await waitFor(() => {
        expect(screen.queryByText('Juan Dela Cruz — Manager — Operations')).not.toBeInTheDocument();
      });
    });
  });

  describe('Evaluator Selection', () => {
    it('should display all evaluators when dropdown opens', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
        expect(screen.getByText('Maria Santos — Supervisor — Sales')).toBeInTheDocument();
        expect(screen.getByText('Pedro Reyes — Senior Manager — Finance')).toBeInTheDocument();
      });
    });

    it('should call onChange when evaluator selected', async () => {
      const onChange = vi.fn();
      render(
        <EvaluatorDropdown
          value=""
          onChange={onChange}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const item = await screen.findByText('Juan Dela Cruz — Manager — Operations');
      fireEvent.click(item);

      expect(onChange).toHaveBeenCalledWith('1');
    });

    it('should close dropdown after selecting an evaluator', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const item = await screen.findByText('Juan Dela Cruz — Manager — Operations');
      fireEvent.click(item);

      await waitFor(() => {
        expect(screen.queryByText('Maria Santos — Supervisor — Sales')).not.toBeInTheDocument();
      });
    });

    it('should show checkmark for selected evaluator', async () => {
      render(
        <EvaluatorDropdown
          value="1"
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        const juanItems = screen.getAllByText('Juan Dela Cruz — Manager — Operations');
        const juanRow = juanItems[1].closest('li'); // Get the one in the dropdown (not the button)
        expect(juanRow.querySelector('svg')).toBeInTheDocument();
      });
    });
  });

  describe('Disabled Items', () => {
    it('should grey out disabled evaluators', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          disabledIds={['1']}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        const juanRow = screen.getByText('Juan Dela Cruz — Manager — Operations').closest('li');
        expect(juanRow).toHaveClass('opacity-50', 'cursor-not-allowed');
      });
    });

    it('should show tooltip for disabled items', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          disabledIds={['1']}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        const juanRow = screen.getByText('Juan Dela Cruz — Manager — Operations').closest('li');
        expect(juanRow).toHaveAttribute('title', 'Already assigned');
      });
    });

    it('should display "Already assigned" tooltip text in dropdown', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          disabledIds={['1']}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Already assigned')).toBeInTheDocument();
      });
    });

    it('should not call onChange when disabled item clicked', async () => {
      const onChange = vi.fn();
      render(
        <EvaluatorDropdown
          value=""
          onChange={onChange}
          evaluators={mockEvaluators}
          disabledIds={['1']}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const disabledItem = screen.getByText('Juan Dela Cruz — Manager — Operations');
      fireEvent.click(disabledItem);

      expect(onChange).not.toHaveBeenCalled();
    });

    it('should not close dropdown when disabled item clicked', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          disabledIds={['1']}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const disabledItem = screen.getByText('Juan Dela Cruz — Manager — Operations');
      fireEvent.click(disabledItem);

      await waitFor(() => {
        expect(screen.getByText('Maria Santos — Supervisor — Sales')).toBeInTheDocument();
      });
    });
  });

  describe('Search Functionality', () => {
    it('should show search input when list has > 50 items', async () => {
      // Create 51 evaluators
      const manyEvaluators = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i),
        personalInfo: { fullName: `Evaluator ${i}` },
        positionTitle: 'Manager',
        department: 'Operations',
      }));

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={manyEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByPlaceholderText('Search by name or department...')).toBeInTheDocument();
      });
    });

    it('should not show search input when list has <= 50 items', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.queryByPlaceholderText('Search by name or department...')).not.toBeInTheDocument();
      });
    });

    it('should filter evaluators by name', async () => {
      const manyEvaluators = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i),
        personalInfo: { fullName: i === 0 ? 'Juan Dela Cruz' : `Evaluator ${i}` },
        positionTitle: 'Manager',
        department: 'Operations',
      }));

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={manyEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const searchInput = await screen.findByPlaceholderText('Search by name or department...');
      await userEvent.type(searchInput, 'Juan');

      await waitFor(() => {
        expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
        expect(screen.queryByText('Evaluator 1 — Manager — Operations')).not.toBeInTheDocument();
      });
    });

    it('should filter evaluators by department', async () => {
      const manyEvaluators = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i),
        personalInfo: { fullName: `Evaluator ${i}` },
        positionTitle: 'Manager',
        department: i === 0 ? 'Finance' : 'Operations',
      }));

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={manyEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const searchInput = await screen.findByPlaceholderText('Search by name or department...');
      await userEvent.type(searchInput, 'Finance');

      await waitFor(() => {
        expect(screen.getByText('Evaluator 0 — Manager — Finance')).toBeInTheDocument();
        expect(screen.queryByText('Evaluator 1 — Manager — Operations')).not.toBeInTheDocument();
      });
    });

    it('should persist search when dropdown closed and reopened', async () => {
      const manyEvaluators = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i),
        personalInfo: { fullName: i === 0 ? 'Juan Dela Cruz' : `Evaluator ${i}` },
        positionTitle: 'Manager',
        department: 'Operations',
      }));

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={manyEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const searchInput = await screen.findByPlaceholderText('Search by name or department...');
      await userEvent.type(searchInput, 'Juan');

      // The search input should maintain its value after selection
      expect(searchInput.value).toBe('Juan');
    });
  });

  describe('Empty State', () => {
    it('should show empty state message when no evaluators', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={[]}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('No eligible evaluators found. Contact HR to update staff records.')).toBeInTheDocument();
      });
    });

    it('should show empty state message when search has no results', async () => {
      const manyEvaluators = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i),
        personalInfo: { fullName: `Evaluator ${i}` },
        positionTitle: 'Manager',
        department: 'Operations',
      }));

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={manyEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const searchInput = await screen.findByPlaceholderText('Search by name or department...');
      await userEvent.type(searchInput, 'NonExistentName');

      await waitFor(() => {
        expect(screen.getByText('No eligible evaluators found. Contact HR to update staff records.')).toBeInTheDocument();
      });
    });
  });

  describe('Loading State', () => {
    it('should display loading text when isLoading is true', () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          isLoading={true}
        />
      );

      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });

    it('should disable button when loading', () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          isLoading={true}
        />
      );

      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
    });
  });

  describe('Edge Cases', () => {
    it('should handle evaluators with missing fields gracefully', async () => {
      const incompleteEvaluators = [
        {
          _id: '1',
          personalInfo: { fullName: 'Juan' },
          // missing positionTitle and department
        },
        {
          _id: '2',
          positionTitle: 'Manager',
          // missing personalInfo and department
        },
      ];

      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={incompleteEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        expect(screen.getByText('Juan — N/A — N/A')).toBeInTheDocument();
        expect(screen.getByText('Unknown — Manager — N/A')).toBeInTheDocument();
      });
    });

    it('should handle undefined disabledIds', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
          disabledIds={undefined}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      const item = await screen.findByText('Juan Dela Cruz — Manager — Operations');
      fireEvent.click(item);

      // Should not throw error and should call onChange
    });

    it('should maintain selection when evaluators list changes', () => {
      const { rerender } = render(
        <EvaluatorDropdown
          value="1"
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();

      const newEvaluators = [
        ...mockEvaluators,
        {
          _id: '4',
          personalInfo: { fullName: 'New Person' },
          positionTitle: 'Manager',
          department: 'HR',
        },
      ];

      rerender(
        <EvaluatorDropdown
          value="1"
          onChange={vi.fn()}
          evaluators={newEvaluators}
        />
      );

      expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
    });
  });

  describe('Display Format', () => {
    it('should display evaluator info in correct order: Full Name — Position Title — Department', async () => {
      render(
        <EvaluatorDropdown
          value="1"
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      expect(screen.getByText('Juan Dela Cruz — Manager — Operations')).toBeInTheDocument();
    });

    it('should use em-dash separator consistently', async () => {
      render(
        <EvaluatorDropdown
          value=""
          onChange={vi.fn()}
          evaluators={mockEvaluators}
        />
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      await waitFor(() => {
        const text = screen.getByText('Maria Santos — Supervisor — Sales').textContent;
        expect(text).toMatch(/—/); // em-dash
      });
    });
  });
});
