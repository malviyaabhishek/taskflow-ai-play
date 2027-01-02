Feature: Task lifecycle
  The task API persists commands as ordered events and updates the task board projection.

  Scenario: Create, complete, and replay a task
    Given I am authenticated as "cucumber-assignee"
    When I create a task titled "Cucumber lifecycle task" assigned to me
    And I move the task to "IN_PROGRESS"
    And I move the task to "DONE"
    Then the task board eventually shows the task as "DONE"
    And its event history contains versions 1, 2, and 3
    And replaying the task through version 2 shows status "IN_PROGRESS"
