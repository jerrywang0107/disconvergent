// Game level data. Edit through the local level admin.
(function (global) {
  'use strict';
  global.DL = global.DL || {};
  global.DL.levels = [
  {
    "id": 1,
    "mode": "turn",
    "title": "代入极限与约化公因式",
    "cards": [
      "代入极限",
      "约化公因式"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "x^2 + 3*x - 1",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 9
      },
      {
        "expr": "(x^2 - 1)/(x - 1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      },
      {
        "expr": "(x^3 - 8)/(x - 2)",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 12
      }
    ]
  },
  {
    "id": 2,
    "mode": "turn",
    "title": "无穷大比较",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "ln(x)/x",
        "point": "x->inf",
        "varName": "n",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "x/(ln(x)^2)",
        "point": "x->inf",
        "varName": "n",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": "+inf"
      },
      {
        "expr": "e^x/x^4",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": "+inf"
      }
    ]
  },
  {
    "id": 3,
    "mode": "turn",
    "title": "分子有理化",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(sqrt(x + 1) - 1)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "sqrt(x^2 + x) - x",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      },
      {
        "expr": "(1 - sqrt(1 - x^2))/x^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 4,
    "mode": "turn",
    "title": "通分",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "1/(x - 2) - 4/(x^2 - 4)",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "1/(x - 1) - 2/(x^2 - 1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "1/x - 1/(x^2 + x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      }
    ]
  },
  {
    "id": 5,
    "mode": "turn",
    "title": "重要极限",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "sin(2*x)/(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(1 + 1/(3*x))^(3*x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2.718281828459045
      },
      {
        "expr": "(1 + 2*x)^(1/(3*x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1.9477340410546757
      }
    ]
  },
  {
    "id": 6,
    "mode": "turn",
    "title": "等价无穷小",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(e^x - 1)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "ln(1 + x)/sin(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(1 - cos(x))/(tan(2*x)^2)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.125
      }
    ]
  },
  {
    "id": 7,
    "mode": "turn",
    "title": "洛必达法则",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达"
    ],
    "hmax": 18,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(e^x - 1 - x)/x^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(x + ln(x))/(x - ln(x))",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "(e^x - e^(-x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 8,
    "mode": "turn",
    "title": "取对数",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "x^(1/x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "cos(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "((x + 3)/(x + 1))^x",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 7.38905609893065
      }
    ]
  },
  {
    "id": 9,
    "mode": "turn",
    "title": "泰勒展开",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 19,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(sin(x) - x)/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -0.16666666666666666
      },
      {
        "expr": "(cos(x) - e^(-x^2/2))/x^4",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -0.08333333333333333
      },
      {
        "expr": "(e^x - cos(x) - x - x^2)/(tan(x) - sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.3333333333333333
      }
    ]
  },
  {
    "id": 10,
    "mode": "turn",
    "title": "综合闯关",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 16,
    "stages": [
      1,
      2,
      3
    ],
    "monsters": [
      {
        "expr": "ln(1 + 2*x)/sin(3*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.6666666666666666
      },
      {
        "expr": "(cos(x) - e^(2*x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -2
      },
      {
        "expr": "(sqrt(1 + tan(x)) - sqrt(1 + sin(x)))/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "(1 - cos(x))/sin(x)^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "tan(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "(sqrt(1 + sin(x)^2) - 1)/(x*tan(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 11,
    "mode": "realtime",
    "title": "综合闯关 · 终局",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "通分",
      "重要极限",
      "配凑",
      "等价无穷小",
      "洛必达",
      "取对数",
      "泰勒展开"
    ],
    "hmax": 16,
    "stages": [
      1,
      2,
      3
    ],
    "monsters": [
      {
        "expr": "(cos(x) - e^(2*x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -2
      },
      {
        "expr": "ln(1 + 2*x)/sin(3*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.6666666666666666
      },
      {
        "expr": "tan(x)^(1/sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0
      },
      {
        "expr": "(1 - cos(x))/sin(x)^2",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(sqrt(1 + tan(x)) - sqrt(1 + sin(x)))/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.25
      },
      {
        "expr": "(sqrt(1 + sin(x)^2) - 1)/(x*tan(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 16,
    "practice": true,
    "title": "落笔",
    "mode": "turn",
    "cards": [
      "代入极限"
    ],
    "hmax": 20,
    "stages": [
      2
    ],
    "monsters": [
      {
        "expr": "(1-x^2)/(1-x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 0
        },
        "truth": 1
      },
      {
        "expr": "(x^2+5)/(x-3)",
        "point": "x->2",
        "intent": {
          "type": "attack",
          "value": 0
        },
        "truth": -9
      }
    ]
  },
  {
    "id": 17,
    "practice": true,
    "title": "热身",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式"
    ],
    "hmax": 20,
    "stages": [
      2
    ],
    "monsters": [
      {
        "expr": "sqrt(x^2-2*x+5)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 0
        },
        "truth": 2.23606797749979
      },
      {
        "expr": "2-1/x+1/x^2",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 18,
    "practice": true,
    "title": "初试",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式"
    ],
    "hmax": 20,
    "stages": [
      2
    ],
    "monsters": [
      {
        "expr": "sin(2*x)^3",
        "point": "x->0.7853981633974483",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(4*x^3-2*x^2+x)/(3*x^2+2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 19,
    "practice": true,
    "title": "起步",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(x^2-3)/(x^2+1)",
        "point": "x->1.7320508075688772",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0
      },
      {
        "expr": "e^(1/x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(2*x+1)/x",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 20,
    "practice": true,
    "title": "辨形",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "重要极限"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(1+1/x)*(2-1/x^2)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      },
      {
        "expr": "(x^2-2*x+1)/(x^2-1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0
      },
      {
        "expr": "ln(sin(x)/x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0
      }
    ]
  },
  {
    "id": 21,
    "practice": true,
    "title": "转折",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "等价无穷小"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "ln(2*cos(2*x))",
        "point": "x->0.5235987755982988",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0
      },
      {
        "expr": "(x^2-1)/(2*x^2-x-1)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "tan(3*x)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 3
      }
    ]
  },
  {
    "id": 22,
    "practice": true,
    "title": "连招",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "分子有理化",
      "洛必达",
      "等价无穷小"
    ],
    "hmax": 20,
    "stages": [
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(x^2-6*x+8)/(x^2-5*x+4)",
        "point": "x->4",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.6666666666666666
      },
      {
        "expr": "ln(1+x)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(sqrt(x+1)-1)/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 23,
    "practice": true,
    "title": "取舍",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "通分",
      "等价无穷小",
      "取对数"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "(x^2+x)/(x^4-3*x^2+1)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0
      },
      {
        "expr": "x/tan(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "((1+x)/x)^(2*x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 7.38905609893065
      },
      {
        "expr": "2/(x^2-1)-1/(x-1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -0.5
      }
    ]
  },
  {
    "id": 24,
    "practice": true,
    "title": "蓄势",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "配凑",
      "重要极限",
      "等价无穷小",
      "洛必达"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "tan(3*x)/(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1.5
      },
      {
        "expr": "(1+2*x)^(1/x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 7.38905609893065
      },
      {
        "expr": "x*(sqrt(x^2+1)-x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(ln(x)-1)/(x-e)",
        "point": "x->2.718281828459045",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.36787944117144233
      }
    ]
  },
  {
    "id": 25,
    "practice": true,
    "title": "进阶",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "等价无穷小",
      "配凑",
      "重要极限",
      "洛必达"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "x/tan(2*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(1+1/x)^(x/2)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1.6487212707001282
      },
      {
        "expr": "sin(2*x)/sin(5*x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.4
      },
      {
        "expr": "(e^x-e^(-x))/sin(x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 26,
    "practice": true,
    "title": "拆解",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "等价无穷小",
      "取对数",
      "洛必达"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "((2*x+3)/(2*x+1))^(x+1)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2.718281828459045
      },
      {
        "expr": "x*(e^(1/(2*x))-1)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      },
      {
        "expr": "(1-cos(2*x))/(x*sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      },
      {
        "expr": "(sqrt(5*x-4)-sqrt(x))/(x-1)",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      }
    ]
  },
  {
    "id": 27,
    "practice": true,
    "title": "攻坚",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "配凑",
      "重要极限",
      "取对数",
      "洛必达"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "sin(x)^tan(x)",
        "point": "x->1.5707963267948966",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 1
      },
      {
        "expr": "(1+3*tan(x)^2)^(1/tan(x)^2)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 20.085536923187668
      },
      {
        "expr": "sqrt(x^2+x)-sqrt(x^2-x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(1-x)^(1/x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.36787944117144233
      }
    ]
  },
  {
    "id": 28,
    "practice": true,
    "title": "变招",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "分子有理化",
      "等价无穷小",
      "取对数",
      "洛必达",
      "泰勒展开"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2
    ],
    "monsters": [
      {
        "expr": "((3+x)/(6+x))^((x-1)/2)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.22313016014842982
      },
      {
        "expr": "sin(3*x)/tan(5*x)",
        "point": "x->3.141592653589793",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -0.6
      },
      {
        "expr": "x*tan(x)/(sqrt(1-x^2)-1)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -2
      },
      {
        "expr": "(tan(x)-sin(x))/x^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 29,
    "practice": true,
    "title": "迎战",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "无穷大比较",
      "等价无穷小",
      "洛必达",
      "泰勒展开"
    ],
    "hmax": 20,
    "stages": [
      1,
      2,
      1,
      1
    ],
    "monsters": [
      {
        "expr": "x^2/(2*x+1)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": "+inf"
      },
      {
        "expr": "x-x^2*ln(1+1/x)",
        "point": "x->inf",
        "intent": {
          "type": "attack",
          "value": 3
        },
        "truth": 0.5
      },
      {
        "expr": "ln(sin(x))/(pi-2*x)^2",
        "point": "x->1.5707963267948966",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -0.125
      },
      {
        "expr": "ln(1+x^2)/(1/cos(x)-cos(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 1
      },
      {
        "expr": "(tan(x)-sin(x))/sin(x)^3",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.5
      }
    ]
  },
  {
    "id": 30,
    "practice": true,
    "title": "险峰",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "分子有理化",
      "等价无穷小",
      "通分",
      "取对数",
      "洛必达",
      "泰勒展开"
    ],
    "hmax": 20,
    "stages": [
      1,
      1,
      2,
      1
    ],
    "monsters": [
      {
        "expr": "((1-x^2/2)^(2/3)-1)/(x*ln(1+x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": -0.3333333333333333
      },
      {
        "expr": "((e^x+x)/e^x)^(1/x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 3
        },
        "truth": 2.718281828459045
      },
      {
        "expr": "(e^(3*x)-e^(2*x)-e^x+1)/(((1-x)*(1+x))^(1/3)-1)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -6
      },
      {
        "expr": "(tan(x)-x)/(x-sin(x))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 2
      },
      {
        "expr": "(cos(x)-e^(-x^2/2))/(x^2*(x+ln(1-x)))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": 0.16666666666666666
      }
    ]
  },
  {
    "id": 31,
    "practice": true,
    "title": "压轴",
    "mode": "turn",
    "cards": [
      "代入极限",
      "约化公因式",
      "分子有理化",
      "通分",
      "等价无穷小",
      "洛必达",
      "泰勒展开"
    ],
    "hmax": 20,
    "stages": [
      1,
      2,
      1,
      1
    ],
    "monsters": [
      {
        "expr": "(x-x^x)/(1-x+ln(x))",
        "point": "x->1",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 2
      },
      {
        "expr": "1/ln(1+x)-1/x",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 3
        },
        "truth": 0.5
      },
      {
        "expr": "(sqrt(1+tan(x))-sqrt(1+sin(x)))/(x*sqrt(1+sin(x)^2)-x)",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 1
        },
        "truth": 0.5
      },
      {
        "expr": "(sin(x)-tan(x))/(((1+x^2)^(1/3)-1)*(sqrt(1+sin(x))-1))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -3
      },
      {
        "expr": "(1+x^2/2-sqrt(1+x^2))/((cos(x)-e^(x^2))*sin(x^2))",
        "point": "x->0",
        "intent": {
          "type": "attack",
          "value": 2
        },
        "truth": -0.08333333333333333
      }
    ]
  }
];
})(typeof window !== 'undefined' ? window : globalThis);
// Next level id: 32
