"""Interview question bank used in rule-based (no key) mode.
Each item: q = question, keys = points a strong answer should mention, sample = model answer.
"""

CORE = {
    "electronics": [
        {"q": "What is the difference between a BJT and a MOSFET?",
         "keys": ["current controlled", "voltage controlled", "input impedance", "switching", "gate"],
         "sample": "A BJT is current controlled: base current controls collector current. A MOSFET is voltage controlled: "
                   "gate voltage controls drain current, and it has very high input impedance. MOSFETs switch faster and "
                   "waste less drive power, so they are used in digital ICs and power switching."},
        {"q": "How does an ADC work, and what do resolution and sampling rate mean?",
         "keys": ["analog", "digital", "resolution", "bits", "sampling", "nyquist"],
         "sample": "An ADC converts an analog voltage into a digital number. Resolution is the number of bits, so a "
                   "10-bit ADC gives 1024 levels. The sampling rate must be at least twice the highest signal frequency "
                   "(Nyquist). In my project I used the ESP32's 12-bit ADC to read a sensor."},
    ],
    "digital electronics": [
        {"q": "Explain the difference between combinational and sequential circuits.",
         "keys": ["memory", "clock", "flip-flop", "output depends", "present input"],
         "sample": "In a combinational circuit the output depends only on the present inputs, like an adder or a "
                   "multiplexer. A sequential circuit also depends on past state, so it has memory such as flip-flops and "
                   "usually a clock. Counters and registers are sequential."},
        {"q": "What is a flip-flop, and how is a D flip-flop different from a latch?",
         "keys": ["edge", "level", "clock", "store", "bit"],
         "sample": "A flip-flop stores one bit. A latch is level triggered: it changes whenever enable is high. A D "
                   "flip-flop is edge triggered: it captures D only on the clock edge, which makes timing predictable in "
                   "synchronous designs."},
    ],
    "embedded": [
        {"q": "What is an interrupt, and how do you write a safe ISR?",
         "keys": ["interrupt", "isr", "short", "flag", "volatile", "priority"],
         "sample": "An interrupt pauses the main code so the CPU can handle an urgent event. A safe ISR is short: it "
                   "sets a flag or copies data, and the main loop does the heavy work. Shared variables are declared "
                   "volatile, and I avoid delays and printing inside the ISR."},
        {"q": "What is the difference between a microcontroller and a microprocessor?",
         "keys": ["memory", "peripherals", "on-chip", "external", "power"],
         "sample": "A microcontroller has CPU, memory and peripherals like ADC, timers and UART on one chip, so it suits "
                   "low-power embedded tasks. A microprocessor needs external memory and peripherals and is used where "
                   "more computing power is needed, like PCs."},
    ],
    "c": [
        {"q": "What is a pointer in C, and where have you used one?",
         "keys": ["address", "memory", "dereference", "array", "function"],
         "sample": "A pointer stores the memory address of a variable. I dereference it with * to read or change the "
                   "value. I have used pointers to pass buffers to functions and to access hardware registers in "
                   "embedded C."},
    ],
    "communication": [
        {"q": "Explain amplitude modulation and frequency modulation in simple words.",
         "keys": ["carrier", "amplitude", "frequency", "noise", "bandwidth"],
         "sample": "In AM the amplitude of a carrier wave changes with the message. In FM the frequency changes instead. "
                   "FM resists noise better but needs more bandwidth, which is why FM radio sounds cleaner than AM."},
    ],
    "iot": [
        {"q": "MQTT or HTTP for sensor data: which would you choose and why?",
         "keys": ["lightweight", "publish", "subscribe", "broker", "power", "overhead"],
         "sample": "For frequent sensor data I would choose MQTT. It is lightweight and uses publish-subscribe through a "
                   "broker, so it has less overhead and saves power. HTTP is fine for occasional requests or simple "
                   "dashboards."},
    ],
    "esp32": [
        {"q": "How would you make an ESP32 device survive Wi-Fi drops?",
         "keys": ["reconnect", "buffer", "sd", "retry", "watchdog", "timestamp"],
         "sample": "I would buffer readings locally (RAM or SD card) with timestamps, retry the connection with backoff, "
                   "and upload the backlog when Wi-Fi returns. A watchdog timer restarts the device if it hangs."},
    ],
    "python": [
        {"q": "What is the difference between a list and a tuple in Python?",
         "keys": ["mutable", "immutable", "faster", "key"],
         "sample": "A list is mutable, so I can add or change items. A tuple is immutable, slightly faster, and can be "
                   "used as a dictionary key. I use tuples for fixed records like coordinates."},
    ],
    "machine learning": [
        {"q": "What is overfitting, and how do you prevent it?",
         "keys": ["training", "validation", "generalise", "regularisation", "more data", "dropout"],
         "sample": "Overfitting is when a model learns the training data too closely and fails on new data. I prevent "
                   "it with a validation set, regularisation or dropout, simpler models, and more or augmented data."},
    ],
    "verilog": [
        {"q": "What is the difference between blocking and non-blocking assignments in Verilog?",
         "keys": ["=", "<=", "sequential", "combinational", "race"],
         "sample": "Blocking (=) executes in order, so it is used in combinational logic. Non-blocking (<=) updates all "
                   "at the end of the time step, so it is used in sequential (clocked) logic and avoids race conditions."},
    ],
    "sql": [
        {"q": "Explain an INNER JOIN versus a LEFT JOIN.",
         "keys": ["matching", "all rows", "left table", "null"],
         "sample": "An INNER JOIN returns only rows that match in both tables. A LEFT JOIN returns all rows from the left "
                   "table, with NULLs where the right table has no match."},
    ],
    "dsa": [
        {"q": "What is the time complexity of binary search, and why?",
         "keys": ["log n", "sorted", "half", "divide"],
         "sample": "Binary search is O(log n) because each step halves the search space. It only works on sorted data."},
    ],
    "networking": [
        {"q": "What is the difference between a switch and a router?",
         "keys": ["mac", "ip", "layer 2", "layer 3", "network"],
         "sample": "A switch connects devices within one network using MAC addresses (layer 2). A router connects "
                   "different networks using IP addresses (layer 3)."},
    ],
    "power systems": [
        {"q": "How would you reduce power losses in a distribution network?",
         "keys": ["i2r", "voltage", "power factor", "capacitor", "conductor"],
         "sample": "Losses are mainly I squared R. I would raise distribution voltage, improve power factor with capacitor "
                   "banks, use thicker or better conductors, and balance loads across phases."},
    ],
    "electrical machines": [
        {"q": "How does a transformer work?",
         "keys": ["mutual induction", "flux", "primary", "secondary", "turns ratio"],
         "sample": "AC in the primary winding creates changing flux in the core, which induces voltage in the secondary by "
                   "mutual induction. The voltage ratio equals the turns ratio."},
    ],
}

HR = [
    {"q": "Please introduce yourself in under a minute.",
     "keys": ["name", "degree", "project", "skills", "goal"],
     "sample": "I am Priya, a final-year ECE student from Patna. I work with embedded C, Python and ESP32, and I built "
               "a smart energy meter that uploads readings to the cloud. I enjoy hardware-software work and want to grow "
               "as an embedded engineer in a team that builds real products."},
    {"q": "Why do you want to join this organisation?",
     "keys": ["mission", "role", "skills", "learn", "contribute"],
     "sample": "I want to work on products with real impact. This role matches my embedded and electronics skills, "
               "and I can contribute from day one while learning from experienced engineers."},
    {"q": "Tell me about a time you faced a problem in a project and how you solved it.",
     "keys": ["problem", "tried", "because", "result", "learned"],
     "sample": "In my energy-meter project the readings were noisy. I checked the wiring, added a filter capacitor and "
               "averaged samples in code. Noise dropped a lot, and I learned to debug step by step."},
    {"q": "Where do you see yourself in three years?",
     "keys": ["grow", "skills", "responsibility", "team"],
     "sample": "I see myself as a strong engineer who owns a module end to end, mentors juniors and keeps learning "
               "new technology like Edge AI."},
]

SCENARIO = [
    {"q": "Your device works on the bench but resets randomly in the field. How do you debug it?",
     "keys": ["power", "brownout", "logs", "watchdog", "reproduce", "noise"],
     "sample": "First I would reproduce it and collect logs. I would check the power supply for brownouts, add "
               "decoupling capacitors, check the watchdog and stack usage, and test one change at a time."},
    {"q": "A sensor reading suddenly jumps to wrong values. What steps do you take?",
     "keys": ["wiring", "calibration", "filter", "datasheet", "test"],
     "sample": "I would check wiring and connectors, compare with a known reference, read the datasheet limits, add "
               "filtering or averaging, and recalibrate if needed."},
    {"q": "You have 5 days before a deadline and one feature is not working. What do you do?",
     "keys": ["prioritise", "communicate", "plan", "help", "fallback"],
     "sample": "I would list what works and what doesn't, inform my lead early, break the fix into daily goals, ask for "
               "help where stuck, and prepare a fallback so the core still ships."},
]


def generic(question: str) -> dict:
    return {"q": question, "keys": [w for w in question.lower().replace("?", "").split() if len(w) > 5][:5],
            "sample": "Start with a one-line direct answer, give one reason, add a real example from your own project, "
                      "and end with the result or what you learned."}
