import React, { useState, useEffect } from "react";
import { 
  Search, 
  Filter, 
  Printer, 
  User, 
  Phone, 
  Bus, 
  CheckCircle2, 
  Calendar, 
  Tag, 
  QrCode, 
  ChevronRight, 
  X, 
  Info,
  Layers,
  FileSpreadsheet
} from "lucide-react";

interface BookingRecord {
  bookingId: string;
  busId: string;
  busLine: string;
  plateNumber: string;
  seatId: number;
  passengerName: string;
  phoneNumber: string;
  bookingTime: string;
  ticketCode: string;
}

interface TicketPurchaseHistoryProps {
  bookings: BookingRecord[];
  onSelectedTicketPrint?: (ticket: BookingRecord) => void;
}

export function TicketPurchaseHistory({ bookings, onSelectedTicketPrint }: TicketPurchaseHistoryProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedBusFilter, setSelectedBusFilter] = useState("All");
  const [activeBookings, setActiveBookings] = useState<BookingRecord[]>([]);
  const [inspectingTicket, setInspectingTicket] = useState<BookingRecord | null>(null);
  const [printStatus, setPrintStatus] = useState<string | null>(null);

  // Load distinct bus IDs for filter
  const distinctBuses = ["All", ...Array.from(new Set(bookings.map((b) => b.busId)))];

  useEffect(() => {
    let filtered = bookings;

    // Filter by search term (passenger name, phone number, ticket code)
    if (searchTerm.trim()) {
      const lower = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (b) =>
          b.passengerName.toLowerCase().includes(lower) ||
          b.phoneNumber.toLowerCase().includes(lower) ||
          b.ticketCode.toLowerCase().includes(lower) ||
          b.bookingId.toLowerCase().includes(lower)
      );
    }

    // Filter by bus selection
    if (selectedBusFilter !== "All") {
      filtered = filtered.filter((b) => b.busId === selectedBusFilter);
    }

    // Sort newest first
    filtered = [...filtered].sort(
      (a, b) => new Date(b.bookingTime || 0).getTime() - new Date(a.bookingTime || 0).getTime()
    );

    setActiveBookings(filtered);
  }, [bookings, searchTerm, selectedBusFilter]);

  // Handle printer execution
  const handlePrint = (ticket: BookingRecord) => {
    setPrintStatus(`Sending ${ticket.ticketCode} to system printer queue...`);
    
    // Inject print styling for clean media output of *only* print-area
    let styleTag = document.getElementById("nyaruka-print-style");
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = "nyaruka-print-style";
      styleTag.innerHTML = `
        @media print {
          /* Hide absolutely everything in body */
          body * {
            visibility: hidden !important;
          }
          /* Show print-area and its children exclusively */
          #print-area-outlet, #print-area-outlet * {
            visibility: visible !important;
          }
          #print-area-outlet {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 20px !important;
            background: white !important;
            box-shadow: none !important;
            border: none !important;
          }
        }
      `;
      document.head.appendChild(styleTag);
    }

    setTimeout(() => {
      window.print();
      setPrintStatus(null);
    }, 450);
  };

  // Human friendly time formatting
  const formatTimestamp = (isoString: string) => {
    if (!isoString) return "Just now";
    try {
      const d = new Date(isoString);
      return d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div id="ticket-purchase-history-panel" className="border border-slate-200 bg-white rounded-xl shadow-sm overflow-hidden transition-all duration-300">
      
      {/* Header toolbar */}
      <div className="bg-slate-50 border-b border-slate-100 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="bg-indigo-100/80 p-1.5 rounded-lg text-indigo-700">
            <Layers className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              Boarding Cards & Ticket History Registry
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Securely query, verify status, and print thermal slips for Kigali fleet services.
            </p>
          </div>
        </div>

        {/* Counter badge info */}
        <div className="flex items-center gap-2 text-slate-500 font-mono text-[10.5px]">
          <span className="bg-slate-200/60 border border-slate-250 px-2 py-0.5 rounded font-black uppercase text-[10px] text-slate-700">
            {bookings.length} Registered
          </span>
          {searchTerm && (
            <span className="bg-indigo-50 text-indigo-750 px-2 py-0.5 rounded font-semibold text-[10px]">
              {activeBookings.length} Match
            </span>
          )}
        </div>
      </div>

      {/* Query Filter Control Bar */}
      <div className="p-4 border-b border-slate-100 bg-slate-50/20 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        
        {/* Text Search Input */}
        <div className="md:col-span-7 relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Passenger Name, Carrier Phone, Ticket Code..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-indigo-500 rounded-lg py-1.5 pl-9 pr-4 text-xs font-medium text-slate-700 focus:outline-none transition-colors"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 text-xs font-semibold"
            >
              Clear
            </button>
          )}
        </div>

        {/* Bus ID Dropdown selection */}
        <div className="md:col-span-5 flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="text-[10px] uppercase font-bold text-slate-500 shrink-0 tracking-wider">Bus Filter</span>
          <select
            value={selectedBusFilter}
            onChange={(e) => setSelectedBusFilter(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-lg py-1.5 px-2.5 text-xs text-slate-700 focus:outline-none focus:border-indigo-500 font-mono font-medium transition-colors"
          >
            {distinctBuses.map((busId) => (
              <option key={`bus-opt-${busId}`} value={busId}>
                {busId === "All" ? "All Fleet Coaches" : `Coaster ${busId}`}
              </option>
            ))}
          </select>
        </div>

      </div>

      {/* Grid of issued passes */}
      <div className="p-4">
        {activeBookings.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeBookings.map((ticket) => (
              <div 
                key={`ticket-card-${ticket.bookingId}`}
                className="group relative border border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-indigo-250 rounded-xl p-3.5 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col justify-between"
              >
                
                {/* High contrast strip */}
                <div className="flex justify-between items-start gap-2 border-b border-slate-100 pb-2.5 mb-2.5">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider font-mono text-indigo-650 bg-indigo-50/80 px-1.5 py-0.5 rounded-md border border-indigo-100">
                      {ticket.busId}
                    </span>
                    <span className="text-[9.5px] font-semibold text-slate-450 block mt-1 uppercase">
                      {formatTimestamp(ticket.bookingTime)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[9.5px] text-slate-400 uppercase font-medium font-mono">CODE</span>
                    <span className="text-xs font-black text-slate-750 block font-mono">{ticket.ticketCode}</span>
                  </div>
                </div>

                {/* Main statistics segment */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="text-slate-700 font-bold truncate">{ticket.passengerName}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="text-slate-500 font-mono text-[10.5px]">{ticket.phoneNumber}</span>
                  </div>
                  <div className="flex items-center justify-between bg-slate-100/70 p-1.5 rounded border border-slate-200/50 mt-1">
                    <div className="flex items-center gap-1">
                      <Bus className="h-3 w-3 text-slate-500" />
                      <span className="text-[9.5px] text-slate-500 font-medium font-mono truncate max-w-[130px]" title={ticket.busLine}>
                        {ticket.busLine}
                      </span>
                    </div>
                    <span className="text-[10px] font-black uppercase text-indigo-750 bg-indigo-100 px-1.5 py-0.5 rounded leading-none shrink-0">
                      Seat #{ticket.seatId}
                    </span>
                  </div>
                </div>

                {/* Primary inspect checkout controls */}
                <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1.5">
                  <button
                    onClick={() => setInspectingTicket(ticket)}
                    className="flex-1 bg-white hover:bg-slate-50 border border-slate-250 text-slate-600 hover:text-slate-800 py-1.5 px-2.5 rounded-lg text-[10px] uppercase font-bold tracking-wider inline-flex items-center justify-center gap-1 transition-all pointer-events-auto cursor-pointer"
                  >
                    View Ticket Pass <ChevronRight className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => handlePrint(ticket)}
                    className="bg-slate-800 hover:bg-indigo-700 text-white p-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center border border-transparent transition-all hover:scale-105 pointer-events-auto cursor-pointer"
                    title="Print Receipt Slip"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </button>
                </div>

              </div>
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-slate-200 rounded-xl py-12 px-4 text-center">
            <Info className="h-7 w-7 text-slate-350 mx-auto mb-2" />
            <h4 className="font-bold text-xs text-slate-700 uppercase">No Boarding Passes Found</h4>
            <p className="text-[10.5px] text-slate-400 mt-1 max-w-sm mx-auto leading-relaxed">
              We couldn't locate any matching tickets based on your filter configurations. Complete seat reservations above to populate the ledger.
            </p>
          </div>
        )}
      </div>

      {/* MODAL: HIGH INTERACTIVE BOARDING PASS INSPECTOR & SYSTEM RECOGNITION */}
      {inspectingTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-100 animate-in fade-in-80 zoom-in-95 duration-250">
            
            {/* Modal Header */}
            <div className="bg-slate-850 text-white p-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-1.5">
                <Tag className="h-4 w-4 text-indigo-450" />
                <span className="font-bold text-xs uppercase tracking-wider font-sans">
                  Nyaruka Boarding Receipt Detail
                </span>
              </div>
              <button
                onClick={() => setInspectingTicket(null)}
                className="text-slate-400 hover:text-white transition-colors"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Print area container */}
            <div id="print-area-outlet" className="p-5 font-mono text-xs">
              
              <div className="border border-dashed border-slate-350 bg-slate-50/60 rounded-xl overflow-hidden shadow-inner">
                
                {/* Header segment */}
                <div className="bg-indigo-50/50 border-b border-slate-300 p-4 flex justify-between items-start">
                  <div>
                    <span className="text-[9px] text-white font-bold block bg-slate-800 border border-slate-900 text-center px-2 py-0.5 rounded leading-none uppercase mb-1.5 tracking-tight w-24">
                      nyaruka pass
                    </span>
                    <span className="text-[10px] text-slate-400 block font-bold leading-none">ORDER ID</span>
                    <span className="font-extrabold text-slate-850 text-sm block tracking-widest leading-normal">
                      {inspectingTicket.ticketCode}
                    </span>
                  </div>
                  <QrCode className="h-10 w-10 text-indigo-650 bg-white p-1 rounded border border-slate-200 shadow-sm shrink-0" />
                </div>

                {/* Central receipt values block */}
                <div className="p-4 space-y-3 bg-white border-b border-dashed border-slate-200">
                  <div className="grid grid-cols-2 gap-y-3 gap-x-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <span className="text-slate-400 block font-bold text-[9px] uppercase">Passenger name</span>
                      <strong className="text-slate-800 text-[11px] block truncate font-sans">
                        {inspectingTicket.passengerName}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block font-bold text-[9px] uppercase">Phone payload</span>
                      <strong className="text-slate-800 text-[11px] block font-mono truncate">
                        {inspectingTicket.phoneNumber}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-y-3 gap-x-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <span className="text-slate-400 block font-bold text-[9px] uppercase">Coaster Specs / ID</span>
                      <strong className="text-slate-850 text-[11px] block text-slate-700">
                        {inspectingTicket.busId} ({inspectingTicket.plateNumber || "N/A"})
                      </strong>
                    </div>
                    <div>
                      <span className="text-indigo-650 block font-bold text-[9px] uppercase">Assigned seat</span>
                      <strong className="text-indigo-600 text-sm font-black block">
                        SEAT #{inspectingTicket.seatId}
                      </strong>
                    </div>
                  </div>

                  <div>
                    <span className="text-slate-400 block font-bold text-[9px] uppercase">Transit timetable / line</span>
                    <strong className="text-slate-650 text-[10.5px] block truncate font-sans font-semibold">
                      {inspectingTicket.busLine}
                    </strong>
                  </div>

                  <div className="pt-1.5 grid grid-cols-2 gap-1 text-[9px] text-slate-400 leading-normal">
                    <div>
                      <span>ISSUED TIME:</span>
                      <p className="text-slate-600 font-bold">{formatTimestamp(inspectingTicket.bookingTime)}</p>
                    </div>
                    <div className="text-right">
                      <span>FARE PRICE:</span>
                      <p className="text-emerald-600 font-black text-xs">1,200 RWF</p>
                    </div>
                  </div>

                </div>

                {/* Scissor dotted cutter overlay and barcode aesthetic */}
                <div className="p-3 bg-white flex flex-col items-center justify-center gap-2 border-t border-slate-100 bg-slate-50/10">
                  {/* CSS barcode loops */}
                  <div className="h-8 w-full opacity-70 bg-[repeating-linear-gradient(90deg,#000,#000_1.5px,transparent_1.5px,transparent_4px,#000_4px,#000_5.5px,transparent_5.5px,transparent_7px)] border-b border-slate-100 shadow-inner" />
                  <p className="text-[8px] text-slate-400 select-none tracking-widest font-mono text-center">
                    *TKT-{inspectingTicket.bookingId.substring(0,6).toUpperCase()}*
                  </p>
                </div>

              </div>

              {printStatus && (
                <p className="text-[10px] text-indigo-600 text-center font-bold animate-pulse mt-2.5">
                  {printStatus}
                </p>
              )}
            </div>

            {/* Modal actions */}
            <div className="bg-slate-55 p-3 px-5 border-t border-slate-100 flex items-center justify-between gap-2.5">
              <span className="text-[9.5px] text-slate-405 font-medium leading-relaxed max-w-[150px]">
                Supports physical thermal printers. Use modern browser print configurations.
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setInspectingTicket(null)}
                  className="px-3.5 py-2 hover:bg-slate-100 text-slate-605 border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer select-none"
                >
                  Close
                </button>
                <button
                  onClick={() => handlePrint(inspectingTicket)}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold font-sans inline-flex items-center gap-1.5 shadow-sm hover:scale-102 transition-all cursor-pointer select-none"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Ticket
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
