import random
import time
for _ in range(5):
    print("\033[32m" + random.choice("01010101") + random.choice("01010101") + random.choice("01010101") + "\033[0m")
    time.sleep(0.1)
