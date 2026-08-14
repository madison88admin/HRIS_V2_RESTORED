import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DeliberationSection from '../../components/ui/DeliberationSection';

describe('DeliberationSection', () => {
  const mockPe = {
    _id: '123',
    status: 'deliberation',
    employeeId: {
      firstName: 'John',
      lastName: 'Doe',
      department: 'Engineering',
      position: 'Software Engineer',
    },
    classification: 'Regular',
    evaluationType: '1st-half',
    evaluationStartDate: '2026-01-01',
    evaluationEndDate: '2026-06-30',
    totalScore: 85,
    deliberationScore: null,
    evaluator1Id: 'eval1-id',
    evaluator2Id: 'eval2-id',
    evaluator3Id: 'eval3-id',
    scores: {
      kpi1: { supervisor: 25 },
      kpi2: { supervisor: 8 },
      kpi3: { supervisor: 8 },
      teamKpi: { supervisor: 9 },
      qualityOfWork: { supervisor: 8 },
      accuracy: { supervisor: 8 },
      customerSatisfaction: { supervisor: 7 },
    },
    evaluator2Scores: {
      kpi1: 26,
      kpi2: 8,
      kpi3: 8,
      teamKpi: 9,
      qualityOfWork: 8,
      accuracy: 8,
      customerSatisfaction: 7,
    },
    evaluator3Scores: {
      kpi1: 27,
      kpi2: 8,
      kpi3: 8,
      teamKpi: 9,
      qualityOfWork: 8,
      accuracy: 8,
      customerSatisfaction: 7,
    },
  };

  const mockOnUpdate = vi.fn();
  const mockOnError = vi.fn();

  beforeEach(() => {
    mockOnUpdate.mockClear();
    mockOnError.mockClear();
  });

  describe('Render conditions', () => {
    it('should not render when status is not deliberation', () => {
      const pe = { ...mockPe, status: 'acknowledged' };
      const { container } = render(
        <DeliberationSection
          pe={pe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('should not render when pe is null', () => {
      const { container } = render(
        <DeliberationSection
          pe={null}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('should not render for employee role', () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="employee"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('should render for HR admin', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('Deliberation Panel')).toBeInTheDocument();
    });

    it('should render for assigned evaluator1', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="evaluator1"
          userId="eval1-id"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('Deliberation Panel')).toBeInTheDocument();
    });

    it('should not render for non-assigned evaluator', () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="evaluator1"
          userId="different-id"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(container.firstChild).toBeNull();
    });
  });

  describe('Display components', () => {
    it('should display header with title and subtitle', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('Deliberation Panel')).toBeInTheDocument();
      expect(
        screen.getByText('Review and confirm the final evaluation score')
      ).toBeInTheDocument();
    });

    it('should display employee information', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Engineering')).toBeInTheDocument();
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    });

    it('should display evaluator scores', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('Evaluator 1')).toBeInTheDocument();
      expect(screen.getByText('Evaluator 2')).toBeInTheDocument();
      expect(screen.getByText('Evaluator 3')).toBeInTheDocument();
      expect(screen.getByText('Employee Acknowledged')).toBeInTheDocument();
    });

    it('should display deliberation score input', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = screen.getByPlaceholderText('Enter final score');
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute('type', 'number');
      expect(input).toHaveAttribute('min', '0');
      expect(input).toHaveAttribute('max', '100');
    });
  });

  describe('Input validation', () => {
    it('should accept valid scores 0-100', async () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = container.querySelector('input[type="number"]');

      fireEvent.change(input, { target: { value: '50' } });
      await waitFor(() => {
        expect(mockOnError).not.toHaveBeenCalled();
      });
    });

    it('should reject scores less than 0', async () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = container.querySelector('input[type="number"]');

      fireEvent.change(input, { target: { value: '-5' } });
      await waitFor(() => {
        expect(screen.getByText(/cannot be less than 0/i)).toBeInTheDocument();
      });
    });

    it('should reject scores greater than 100', async () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = container.querySelector('input[type="number"]');

      fireEvent.change(input, { target: { value: '150' } });
      await waitFor(() => {
        expect(
          screen.getByText(/cannot be greater than 100/i)
        ).toBeInTheDocument();
      });
    });

    it('should show live validation errors', async () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = container.querySelector('input[type="number"]');

      fireEvent.change(input, { target: { value: '101' } });
      await waitFor(() => {
        expect(
          screen.getByText(/cannot be greater than 100/i)
        ).toBeInTheDocument();
      });
    });

    it('should disable submit button when validation errors exist', async () => {
      const { container } = render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const input = container.querySelector('input[type="number"]');
      const confirmButton = screen.getByText('Confirm Score');

      fireEvent.change(input, { target: { value: '-5' } });
      await waitFor(() => {
        expect(confirmButton).toBeDisabled();
      });
    });
  });

  describe('Action section', () => {
    it('should display Confirm Score button', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(screen.getByText('Confirm Score')).toBeInTheDocument();
    });

    it('should disable Confirm Score button when score is empty', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      const confirmButton = screen.getByText('Confirm Score');
      expect(confirmButton).toBeDisabled();
    });

    it('should display notification message about employee', () => {
      render(
        <DeliberationSection
          pe={mockPe}
          userRole="hr"
          userId="test-user"
          onUpdate={mockOnUpdate}
          onError={mockOnError}
        />
      );
      expect(
        screen.getByText(/Finalizing this score will notify the employee/i)
      ).toBeInTheDocument();
    });
  });
});
