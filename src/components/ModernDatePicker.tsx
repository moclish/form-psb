import { AnimatePresence, motion } from 'motion/react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

interface ModernDatePickerProps {
  id: string;
  value: string; // YYYY-MM-DD
  hasError: boolean;
  onChange: (nextValue: string) => void;
  onBlur: (currentValue: string) => void;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function formatIndonesianDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${parsed.getDate()} ${MONTH_NAMES[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function ModernDatePicker({
  id,
  value,
  hasError,
  onChange,
  onBlur,
}: ModernDatePickerProps) {
  const today = useMemo(() => new Date(), []);
  const minYear = today.getFullYear() - 25;
  const maxYear = today.getFullYear() - 4;

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      years.push(y);
    }
    return years;
  }, [minYear, maxYear]);

  const parsedSelected = useMemo(() => parseIsoDate(value), [value]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(
    parsedSelected ? parsedSelected.getFullYear() : today.getFullYear() - 12
  );
  const [viewMonth, setViewMonth] = useState<number>(
    parsedSelected ? parsedSelected.getMonth() : 0
  );

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (parsedSelected) {
      setViewYear(parsedSelected.getFullYear());
      setViewMonth(parsedSelected.getMonth());
    }
  }, [parsedSelected]);

  useEffect(() => {
    if (!open) return;

    const isMobileViewport = window.innerWidth < 640;
    const prevOverflow = document.body.style.overflow;
    if (isMobileViewport) {
      document.body.style.overflow = 'hidden';
    }

    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        onBlur(value);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        onBlur(value);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      if (isMobileViewport) {
        document.body.style.overflow = prevOverflow;
      }
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, onBlur, value]);

  const daysGrid = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];

    for (let i = 0; i < firstDayOfMonth; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= totalDays; d += 1) {
      cells.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      if (viewYear > minYear) {
        setViewYear((y) => y - 1);
        setViewMonth(11);
      }
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear < maxYear) {
        setViewYear((y) => y + 1);
        setViewMonth(0);
      }
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formattedDisplay = formatIndonesianDate(value);

  return (
    <div ref={containerRef} className="relative mt-1.5">
      <button
        id={id}
        data-field="tanggalLahir"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={hasError}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (!next) onBlur(value);
            return next;
          });
        }}
        className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-lg border bg-white px-3.5 py-2.5 text-left text-base transition-colors cursor-pointer focus:outline-none sm:min-h-[42px] sm:text-sm ${
          hasError
            ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
            : open
              ? 'border-[#166db3] ring-2 ring-[#166db3]/20'
              : 'border-slate-300 hover:border-slate-400 focus:border-[#166db3] focus:ring-2 focus:ring-[#166db3]/20'
        }`}
      >
        <span
          className={`truncate font-body font-normal ${formattedDisplay ? 'text-slate-900' : 'text-slate-400'}`}
        >
          {formattedDisplay || 'Pilih tanggal'}
        </span>
        <Calendar className={`h-4 w-4 shrink-0 ${open ? 'text-[#166db3]' : 'text-slate-400'}`} />
      </button>

      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-3 backdrop-blur-[1px] sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:z-30 sm:mt-2 sm:block sm:w-[332px] sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
            onClick={() => {
              setOpen(false);
              onBlur(value);
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-label="Pemilih Tanggal Lahir"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:max-w-none sm:rounded-xl sm:shadow-xl"
            >
              {/* Header: Month & Year Selectors */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <button
                  type="button"
                  aria-label="Bulan sebelumnya"
                  onClick={handlePrevMonth}
                  disabled={viewYear === minYear && viewMonth === 0}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 sm:h-8 sm:w-8 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="flex flex-1 items-center justify-center gap-1.5">
                  <select
                    aria-label="Pilih bulan"
                    value={viewMonth}
                    onChange={(e) => setViewMonth(Number(e.target.value))}
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-display text-sm font-semibold text-slate-800 focus:border-[#166db3] focus:outline-none sm:min-h-[34px] sm:px-2 sm:text-xs cursor-pointer"
                  >
                    {MONTH_NAMES.map((mName, idx) => (
                      <option key={mName} value={idx}>
                        {mName}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Pilih tahun"
                    value={viewYear}
                    onChange={(e) => setViewYear(Number(e.target.value))}
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-display text-sm font-semibold text-slate-800 tabular-nums focus:border-[#166db3] focus:outline-none sm:min-h-[34px] sm:px-2 sm:text-xs cursor-pointer"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  aria-label="Bulan berikutnya"
                  onClick={handleNextMonth}
                  disabled={viewYear === maxYear && viewMonth === 11}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 sm:h-8 sm:w-8 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Weekday Header */}
              <div className="mt-3 grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((day) => (
                  <span
                    key={day}
                    className="py-1 font-display text-[11px] font-semibold text-slate-400"
                  >
                    {day}
                  </span>
                ))}
              </div>

              {/* Day Grid */}
              <div className="mt-1 grid grid-cols-7 gap-1">
                {daysGrid.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`empty-${idx}`} className="h-10 sm:h-9" />;
                  }

                  const isSelected = value === cell.iso;
                  const cellDate = new Date(viewYear, viewMonth, cell.day);
                  const isFuture = cellDate > today;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={isFuture}
                      onClick={() => {
                        onChange(cell.iso!);
                        onBlur(cell.iso!);
                        setOpen(false);
                      }}
                      className={`flex h-10 items-center justify-center rounded-lg font-body text-sm font-medium tabular-nums transition-colors sm:h-9 sm:text-xs ${
                        isFuture
                          ? 'text-slate-300 cursor-not-allowed'
                          : isSelected
                            ? 'bg-[#166db3] font-semibold text-white shadow-xs cursor-pointer'
                            : 'text-slate-700 hover:bg-[#eff7fd] hover:text-[#166db3] cursor-pointer'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500 sm:text-[11px]">
                <span>Rentang usia 4–25 tahun</span>
                <div className="flex items-center gap-3">
                  {value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        onBlur('');
                      }}
                      className="font-semibold text-slate-600 hover:text-[#166db3] cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onBlur(value);
                    }}
                    className="font-semibold text-[#166db3] sm:hidden cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
